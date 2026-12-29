"""Build a Store upload from committed sources and a Partner Center identity.

Run python tools/build-store.py identity.json. Copy name, packageIdentity,
packagePublisher, publisherDisplayName and storeId exactly from Partner Center.
Only the temporary checkout receives these values. No certificate is used.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
ARCHES = ("x86", "x64", "ARM")
FIELDS = ("name", "packageIdentity", "packagePublisher", "publisherDisplayName")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def identity(config, product):
    for key in (*FIELDS, "storeId"):
        require(isinstance(config.get(key), str) and config[key].strip(), f"Missing {key}")
    require(re.fullmatch(r"[A-Z0-9]{12}", config["storeId"]), "Invalid Store ID")
    require(re.fullmatch(r"[A-Za-z0-9.-]{3,50}", config["packageIdentity"]), "Invalid package name")
    require(config["packagePublisher"].startswith("CN="), "Invalid publisher")
    for key in ("packageIdentity", "packagePublisher"):
        require(config[key] != product[key], f"Refusing sideload {key}")
    return {**product, **{k: config[k] for k in FIELDS}}


def stage(src, revision, config):
    archive = src.parent / "source.zip"
    subprocess.run(["git", "archive", "--format=zip", "-o", archive, revision], cwd=ROOT, check=True)
    with ZipFile(archive) as z:
        z.extractall(src)
    path = src / "product.json"
    product = identity(config, json.loads(path.read_text(encoding="utf-8")))
    path.write_text(json.dumps(product, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # The sideload iteration history belongs to a different package family.
    (src / "release-metadata.json").rename(src.parent / "sideload.json")
    subprocess.run(["node", "--input-type=module", "-e", """
        import {writeReleaseMetadata} from './tools/release-metadata.mjs';
        writeReleaseMetadata(process.cwd(), {source: {
          sourceRevision: process.argv[1], sourceDirty: false
        }});
    """, revision], cwd=src, check=True)
    for tool in (["update-editor-version.mjs", "--write"], ["release-metadata.mjs"],
                 ["update-editor-version.mjs"]):
        subprocess.run(["node", "tools/" + tool[0], *tool[1:]], cwd=src, check=True)
    return product


def verify(data, product, src):
    expected = (product["packageIdentity"], product["packagePublisher"], product["version"] + ".0")

    def check(node):
        require(tuple(node.get(k) for k in ("Name", "Publisher", "Version")) == expected,
                "Unexpected package identity or version")

    with ZipFile(BytesIO(data)) as bundle:
        require(bundle.testzip() is None and "AppxSignature.p7x" not in bundle.namelist(),
                "Corrupt or signed bundle")
        manifest = ET.fromstring(bundle.read("AppxMetadata/AppxBundleManifest.xml"))
        check(manifest.find("{*}Identity"))
        arches = []
        for item in manifest.findall(".//{*}Package"):
            with ZipFile(BytesIO(bundle.read(item.get("FileName")))) as app:
                require(app.testzip() is None and "AppxSignature.p7x" not in app.namelist(),
                        "Corrupt or signed payload")
                root = ET.fromstring(app.read("AppxManifest.xml"))
                ident = root.find("{*}Identity")
                check(ident)
                if item.get("Type") != "application":
                    continue
                arch = ident.get("ProcessorArchitecture")
                require(arch == item.get("Architecture"), "Architecture mismatch")
                arches.append(arch)
                require(root.find(".//{*}TargetDeviceFamily").get("MinVersion") == "10.0.14393.0",
                        "Windows compatibility changed")
                require(root.findtext("{*}Properties/{*}PublisherDisplayName") == product["publisherDisplayName"]
                        and root.findtext("{*}Properties/{*}DisplayName") == product["name"]
                        and root.find(".//{*}VisualElements").get("DisplayName") == product["name"],
                        "Store display names differ")
                for name in ("release-metadata.json", "release-metadata.js", "index.html", "app.js", "styles.css"):
                    require(app.read("www/" + name) == (src / name).read_bytes(), f"Stale {name}")
    return sorted(arches)


def build(src, product, out, sdk):
    parts = out / "parts"
    parts.mkdir()
    symbols = {}
    project = src / "uwp/MarkdownStudio.Uwp/MarkdownStudio.Uwp.csproj"
    for arch in ARCHES:
        dest = out / arch
        subprocess.run([sdk / "MSBuild/14.0/Bin/MSBuild.exe", project, "/nologo", "/v:minimal",
                        "/p:Configuration=Release", "/p:Platform=" + arch,
                        "/p:AppxPackageSigningEnabled=false", "/p:UapAppxPackageBuildMode=StoreUpload",
                        "/p:AppxPackageDir=" + str(dest) + os.sep], cwd=src, check=True)
        upload, = dest.glob("*.appxupload")
        with ZipFile(upload) as package:
            sym, = [n for n in package.namelist() if n.endswith(".appxsym")]
            symbols[sym] = package.read(sym)
            name, = [n for n in package.namelist() if n.endswith(".appxbundle")]
            data = package.read(name)
            require(verify(data, product, src) == [arch.lower()], "Wrong build architecture")
            with ZipFile(BytesIO(data)) as bundle:
                for n in bundle.namelist():
                    if not n.endswith(".appx"):
                        continue
                    target = parts / Path(n).name
                    if target.exists():
                        with ZipFile(target) as a, ZipFile(BytesIO(bundle.read(n))) as b:
                            require(set(a.namelist()) == set(b.namelist()) and
                                    all(a.read(k) == b.read(k) for k in a.namelist()), f"Conflicting {n}")
                    else:
                        target.write_bytes(bundle.read(n))
    require(len(symbols) == len(ARCHES), "Missing symbol archives")
    version = product["version"] + ".0"
    bundle = out / (product["packageIdentity"] + "_" + version + "_x86_x64_ARM.appxbundle")
    subprocess.run([sdk / "Windows Kits/10/bin/x64/makeappx.exe", "bundle", "/d", parts,
                    "/p", bundle, "/bv", version], check=True)
    upload = out / (bundle.stem + "_bundle.appxupload")
    with ZipFile(upload, "x", ZIP_DEFLATED) as package:
        package.write(bundle, bundle.name)
        for name, content in symbols.items():
            package.writestr(name, content)
    with ZipFile(upload) as package:
        require(package.testzip() is None and verify(package.read(bundle.name), product, src)
                == sorted(a.lower() for a in ARCHES), "Invalid final Store archive")
    checksum = hashlib.sha256(upload.read_bytes()).hexdigest()
    (out / "SHA256SUMS.txt").write_text(f"{checksum}  {upload.name}\n", encoding="ascii")
    print(upload, checksum)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("identity_json", type=Path)
    args = parser.parse_args()
    config = json.loads(args.identity_json.read_text(encoding="utf-8-sig"))
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    output = ROOT / "artifacts/store"
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="typelle-") as tmp:
        src = Path(tmp) / "src"
        product = stage(src, revision, config)
        out = Path(tempfile.mkdtemp(prefix=product["version"] + "-", dir=output))
        (out / "identity.json").write_text(json.dumps({k: config[k] for k in (*FIELDS, "storeId")}, indent=2), encoding="utf-8")
        build(src, product, out, Path(os.environ["ProgramFiles(x86)"]))

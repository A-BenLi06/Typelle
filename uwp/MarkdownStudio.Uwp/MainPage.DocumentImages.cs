using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Windows.Data.Json;
using Windows.Security.Cryptography;
using Windows.Security.Cryptography.Core;
using Windows.Storage;
using Windows.Storage.AccessCache;
using Windows.Storage.Pickers;

namespace MarkdownStudio.Uwp
{
    public sealed partial class MainPage
    {
        private static readonly Dictionary<string, string> DocumentImageExtensions =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["image/png"] = ".png", ["image/jpeg"] = ".jpg", ["image/gif"] = ".gif",
                ["image/bmp"] = ".bmp", ["image/svg+xml"] = ".svg", ["image/webp"] = ".webp",
                ["image/x-icon"] = ".ico", ["image/vnd.microsoft.icon"] = ".ico",
                ["image/tiff"] = ".tiff", ["image/avif"] = ".avif"
            };

        // Folder access is granted by the user, kept independently of a file
        // binding, and checked against the exact document on every request.
        private const string LegacyImageFolderAccessToken = "zenmd-document-image-folder";

        private static string GetImageFolderAccessToken(string parentPath)
        {
            var path = CryptographicBuffer.ConvertStringToBinary(parentPath.ToUpperInvariant(), BinaryStringEncoding.Utf8);
            var hash = HashAlgorithmProvider.OpenAlgorithm(HashAlgorithmNames.Sha256).HashData(path);
            return LegacyImageFolderAccessToken + ":" + CryptographicBuffer.EncodeToHexString(hash);
        }

        private static bool IsDocumentImageFolder(StorageFolder folder, string parentPath)
        {
            return folder != null && !string.IsNullOrEmpty(parentPath) &&
                string.Equals(folder.Path, parentPath, StringComparison.OrdinalIgnoreCase);
        }

        private static void RememberDocumentImageFolder(StorageFolder folder, string parentPath, string fileName)
        {
            if (!IsDocumentImageFolder(folder, parentPath))
                throw new InvalidOperationException("Choose the folder containing " + fileName + ".");
            StorageApplicationPermissions.FutureAccessList.AddOrReplace(GetImageFolderAccessToken(parentPath), folder);
        }

        private static async Task<StorageFolder> TryGetGrantedImageFolderAsync(StorageItemAccessList access, string token, string parentPath)
        {
            if (!access.ContainsItem(token)) return null;
            try
            {
                var folder = await access.GetFolderAsync(token, AccessCacheOptions.DisallowUserInput);
                return IsDocumentImageFolder(folder, parentPath) ? folder : null;
            }
            catch (Exception)
            {
                // An unavailable provider or disconnected drive can return later.
                return null;
            }
        }

        private static async Task<StorageFolder> GetGrantedImageFolderAsync(string parentPath)
        {
            if (string.IsNullOrEmpty(parentPath)) return null;
            var access = StorageApplicationPermissions.FutureAccessList;
            var folder = await TryGetGrantedImageFolderAsync(access, GetImageFolderAccessToken(parentPath), parentPath);
            return folder ?? await TryGetGrantedImageFolderAsync(access, LegacyImageFolderAccessToken, parentPath);
        }

        private async Task<StorageFile> GetDocumentImageFileAsync(string token)
        {
            if (string.IsNullOrWhiteSpace(token)) throw new InvalidOperationException("Save the document before using local image files.");
            return token == currentMarkdownToken && currentMarkdownFile != null ? currentMarkdownFile :
                await StorageApplicationPermissions.MostRecentlyUsedList.GetFileAsync(token);
        }

        private async Task<StorageFolder> GetDocumentImageFolderAsync(StorageFile file)
        {
            try
            {
                var folder = await file.GetParentAsync();
                if (folder != null) return folder;
            }
            catch (UnauthorizedAccessException) { }
            return await GetGrantedImageFolderAsync(string.IsNullOrEmpty(file.Path) ? null : Path.GetDirectoryName(file.Path));
        }

        private async Task<JsonObject> AuthorizeDocumentImagesAsync(string token)
        {
            var file = await GetDocumentImageFileAsync(token);
            var picker = new FolderPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
            picker.FileTypeFilter.Add("*");
            var folder = await picker.PickSingleFolderAsync();
            if (folder == null) return new JsonObject { ["canceled"] = JsonValue.CreateBooleanValue(true) };
            var parentPath = string.IsNullOrEmpty(file.Path) ? null : Path.GetDirectoryName(file.Path);
            RememberDocumentImageFolder(folder, parentPath, file.Name);
            return new JsonObject { ["authorized"] = JsonValue.CreateBooleanValue(true) };
        }

        private static async Task<JsonObject> PickDocumentImageAsync()
        {
            var picker = new FileOpenPicker
            {
                SuggestedStartLocation = PickerLocationId.PicturesLibrary,
                ViewMode = PickerViewMode.Thumbnail
            };
            foreach (var extension in DocumentImageExtensions.Values.Distinct(StringComparer.OrdinalIgnoreCase))
                picker.FileTypeFilter.Add(extension);
            picker.FileTypeFilter.Add(".jpeg");
            picker.FileTypeFilter.Add(".tif");

            var image = await picker.PickSingleFileAsync();
            if (image == null) return new JsonObject { ["canceled"] = JsonValue.CreateBooleanValue(true) };
            return new JsonObject
            {
                ["fileName"] = JsonValue.CreateStringValue(image.Name),
                ["dataUrl"] = JsonValue.CreateStringValue(await ReadDocumentImageDataUrlAsync(image))
            };
        }

        private static async Task<string> ReadDocumentImageDataUrlAsync(StorageFile image)
        {
            var mime = image.ContentType;
            if (string.IsNullOrEmpty(mime) || !mime.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("The file is not an image.");
            var bytes = await FileIO.ReadBufferAsync(image);
            return "data:" + mime + ";base64," + CryptographicBuffer.EncodeToBase64String(bytes);
        }

        private async Task<JsonObject> ResolveDocumentImagesAsync(string token, JsonArray sources)
        {
            var file = await GetDocumentImageFileAsync(token);
            var folder = await GetDocumentImageFolderAsync(file);
            var resources = new JsonObject();
            var errors = new JsonObject();
            foreach (var value in sources)
            {
                var source = value.GetString();
                try
                {
                    if (folder == null) throw new UnauthorizedAccessException("Allow access to the document folder to load this image.");
                    var relative = Uri.UnescapeDataString(source.Split('#', '?')[0]).Replace('/', '\\');
                    if (string.IsNullOrWhiteSpace(relative) || Path.IsPathRooted(relative) ||
                        relative.Split('\\').Any(part => part == "..") || relative.IndexOf(':') >= 0)
                        throw new InvalidOperationException("Local images must be inside the document folder. Copy this image into that folder and update its link.");
                    var parts = relative.Split(new[] { '\\' }, StringSplitOptions.RemoveEmptyEntries).Where(part => part != ".").ToArray();
                    if (parts.Length == 0) throw new InvalidOperationException("The image path is empty.");
                    var imageFolder = folder;
                    for (var index = 0; index < parts.Length - 1; index++) imageFolder = await imageFolder.GetFolderAsync(parts[index]);
                    var image = await imageFolder.GetFileAsync(parts[parts.Length - 1]);
                    resources[source] = JsonValue.CreateStringValue(await ReadDocumentImageDataUrlAsync(image));
                }
                catch (Exception ex) { errors[source] = JsonValue.CreateStringValue(ex.Message); }
            }
            return new JsonObject
            {
                ["resources"] = resources, ["errors"] = errors,
                ["needsFolderAccess"] = JsonValue.CreateBooleanValue(folder == null)
            };
        }

        private async Task<JsonObject> StoreDocumentImageAsync(string token, string fileName, string dataUrl)
        {
            var document = await GetDocumentImageFileAsync(token);
            var folder = await GetDocumentImageFolderAsync(document);
            if (folder == null)
                return new JsonObject { ["needsFolderAccess"] = JsonValue.CreateBooleanValue(true) };
            var separator = dataUrl.IndexOf(',');
            if (separator < 0 || !dataUrl.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase) ||
                !dataUrl.Substring(0, separator).EndsWith(";base64", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("The image could not be read as image data.");
            var bytes = CryptographicBuffer.DecodeFromBase64String(dataUrl.Substring(separator + 1));
            var mime = dataUrl.Substring(5, separator - 5).Split(';')[0].ToLowerInvariant();
            string extension;
            if (!DocumentImageExtensions.TryGetValue(mime, out extension)) throw new InvalidOperationException("This image type cannot be stored as a local attachment. Turn off relative image paths to embed it instead.");
            var assetsName = Path.GetFileNameWithoutExtension(document.Name) + ".assets";
            var assets = await folder.CreateFolderAsync(assetsName, CreationCollisionOption.OpenIfExists);
            var safeName = Path.GetFileName(fileName ?? string.Empty);
            if (string.IsNullOrWhiteSpace(safeName)) throw new InvalidOperationException("The image needs a file name.");
            safeName = Path.GetFileNameWithoutExtension(safeName) + extension;
            var image = await assets.CreateFileAsync(safeName, CreationCollisionOption.GenerateUniqueName);
            try
            {
                var status = await CachedFileWrite.WriteAsync(image, async () => await FileIO.WriteBufferAsync(image, bytes));
                if (!CachedFileWrite.IsComplete(status)) throw new InvalidOperationException("The image file could not be committed. The image was not inserted.");
            }
            catch
            {
                try { await image.DeleteAsync(); } catch (Exception) { }
                throw;
            }
            return new JsonObject
            {
                ["complete"] = JsonValue.CreateBooleanValue(true),
                ["source"] = JsonValue.CreateStringValue(Uri.EscapeDataString(assets.Name) + "/" + Uri.EscapeDataString(image.Name))
            };
        }

#if DEBUG
        private async Task<JsonObject> DebugRunImageSelfTestAsync()
        {
            const string expected = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=";
            var folder = await ApplicationData.Current.TemporaryFolder.CreateFolderAsync("ZenMD-image-selftest-" + Guid.NewGuid().ToString("N"), CreationCollisionOption.FailIfExists);
            string token = null;
            try
            {
                var independentGrants = await DebugVerifyImageFolderGrantsAsync(folder);
                var document = await folder.CreateFileAsync("Image document.md", CreationCollisionOption.FailIfExists);
                token = AddToRecentFiles(document);
                var first = await StoreDocumentImageAsync(token, "picture.txt", expected);
                var second = await StoreDocumentImageAsync(token, "picture.png", expected);
                var firstSource = GetString(first, "source");
                var secondSource = GetString(second, "source");
                var savedMarkdown = "![image](" + firstSource + ")";
                var write = await SaveMarkdownAsync(document.DisplayName, savedMarkdown, false, ".md", token);
                var resolved = await ResolveDocumentImagesAsync(token, new JsonArray { JsonValue.CreateStringValue(firstSource), JsonValue.CreateStringValue(secondSource), JsonValue.CreateStringValue("../outside.png") });
                var resources = GetObject(resolved, "resources");
                var errors = GetObject(resolved, "errors");
                var ok = GetBoolean(first, "complete") && GetBoolean(second, "complete") && firstSource != secondSource &&
                    GetString(resources, firstSource) == expected && GetString(resources, secondSource) == expected &&
                    errors.ContainsKey("../outside.png") && (await FileIO.ReadTextAsync(document)) == savedMarkdown &&
                    firstSource.EndsWith(".png", StringComparison.OrdinalIgnoreCase) && GetBoolean(write, "complete") && independentGrants;
                return new JsonObject
                {
                    ["ok"] = JsonValue.CreateBooleanValue(ok),
                    ["complete"] = JsonValue.CreateBooleanValue(ok),
                    ["collisionSafe"] = JsonValue.CreateBooleanValue(firstSource != secondSource),
                    ["folderGrantsIndependent"] = JsonValue.CreateBooleanValue(independentGrants),
                    ["imageRoundTrip"] = JsonValue.CreateBooleanValue(GetString(resources, firstSource) == expected),
                    ["extensionMatchesMime"] = JsonValue.CreateBooleanValue(firstSource.EndsWith(".png", StringComparison.OrdinalIgnoreCase)),
                    ["markdownWriteComplete"] = JsonValue.CreateBooleanValue(GetBoolean(write, "complete")),
                    ["outsideFolderRejected"] = JsonValue.CreateBooleanValue(errors.ContainsKey("../outside.png"))
                };
            }
            finally
            {
                if (token != null && StorageApplicationPermissions.MostRecentlyUsedList.ContainsItem(token)) StorageApplicationPermissions.MostRecentlyUsedList.Remove(token);
                await folder.DeleteAsync(StorageDeleteOption.PermanentDelete);
            }
        }

        private static async Task<bool> DebugVerifyImageFolderGrantsAsync(StorageFolder first)
        {
            var second = await first.CreateFolderAsync("Second folder", CreationCollisionOption.FailIfExists);
            var firstToken = GetImageFolderAccessToken(first.Path);
            var secondToken = GetImageFolderAccessToken(second.Path);
            var access = StorageApplicationPermissions.FutureAccessList;
            try
            {
                RememberDocumentImageFolder(first, first.Path, "First.md");
                var firstBefore = await GetGrantedImageFolderAsync(first.Path);
                RememberDocumentImageFolder(second, second.Path, "Second.md");
                var secondGranted = await GetGrantedImageFolderAsync(second.Path);
                var firstAfter = await GetGrantedImageFolderAsync(first.Path);
                var mismatched = await TryGetGrantedImageFolderAsync(access, secondToken, first.Path);
                return IsDocumentImageFolder(firstBefore, first.Path) &&
                    IsDocumentImageFolder(secondGranted, second.Path) &&
                    IsDocumentImageFolder(firstAfter, first.Path) && mismatched == null;
            }
            finally
            {
                if (access.ContainsItem(firstToken)) access.Remove(firstToken);
                if (access.ContainsItem(secondToken)) access.Remove(secondToken);
            }
        }
#endif
    }
}

# -*- coding: utf-8 -*-
"""Fix JsonValue.CreateString -> CreateStringValue in the UWP host."""
import io

p = "uwp/MarkdownStudio.Uwp/MainPage.xaml.cs"
s = io.open(p, encoding="utf-8").read()
before = s
s = s.replace("JsonValue.CreateString(", "JsonValue.CreateStringValue(")
if s != before:
    io.open(p, "w", encoding="utf-8", newline="\r\n").write(s)
    print("normalized")
else:
    print("already clean")

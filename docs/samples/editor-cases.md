# Editor examples

Open this file in either product. Use write mode to edit, then read mode to inspect the result. The [code review](../editor-code-core-review.md) describes verified behavior; the JSON fixtures in `tests/` contain exact text, invisible whitespace and selection expectations.

## Nested fences

The original example is one Rust code block. Its inner three backticks and Chinese text are literal code:

````rust
 ``` dai'ma'kuai代码块
````

Paste a line of three backticks into a shorter Markdown fence. The outer fence must grow if necessary, so the pasted text stays inside the block:

````markdown
```text
literal inner fence
```
````

Tildes also delimit code. An unknown language remains editable as plain code:

~~~unknown
alpha

beta
~~~

## Indentation and selections

Place the caret between the braces in `fn main() {}` and press Enter. The inner line uses the configured code indentation. On an indented line, Enter retains indentation and Shift+Enter inserts a literal newline.

```rust
fn main() {}

fn example() {
    let values = [1, 2, 3];
    for value in values {
        println!("{}", value);
    }
}
```

Select code across several lines in either direction, then try Tab and Shift+Tab. A selection ending at the start of a line does not indent that last line. Backspace at a row start joins it with the previous row; Delete at a row end joins the following row.

```text
    alpha
  beta
gamma
```

An opening fence may be indented up to three spaces. That indentation is removed from the displayed code body:

  ```text
  alpha
 beta
  ```

Indented code remains a separate supported form:

    alpha
    beta

## Highlighting and language tools

Multiline tokens retain their context on every row. Empty lines are truly empty; they do not acquire filler spaces from highlighting.

```javascript {1,2} title="multiline-comment"
/* first line
second line */
const message = `first
second`;

console.log(message);
```

Click a code block to open its tools. Change its language, then undo. The info-string metadata and code text should survive. Copy should return only the body text. Converting to a paragraph retains line breaks.

```C++
#include <iostream>
int main() {
    std::cout << "Hello" << '\n';
}
```

```C#
class Example {
    static void Main() {
        System.Console.WriteLine("Hello");
    }
}
```

## Literal paste and Unicode

Paste rich HTML or a URL inside this code. The inserted content stays literal; it does not become a link, image or formatted text.

```html
<b>literal markup</b>
https://example.com/a
```

The following line contains an emoji, a combining accent and Chinese characters. Selection and replacement must preserve the remaining characters.

```text
A😀é中文Z
```

The code fixtures also contain CRLF clipboard input, tabs, whitespace-only lines and trailing spaces. Their escaped JSON strings preserve those invisible details when copied between tools.

## Code inside a quote

Editing this body must not expose gutter digits or turn the block into inline source syntax:

> ```text
> alpha
> beta
> ```

## Headings and paragraphs

### A heading to split

Place the caret in the middle of the heading and press Enter. The suffix becomes a paragraph. At the start of the heading, Enter opens a paragraph above it.

alpha

beta

gamma

Use the three short paragraphs above for selections across paragraphs. Try Enter, Shift+Enter, Backspace and Delete, then insert `X` and undo/redo. Both retained text halves and the insertion destination matter.

## Tables

Tab moves through cells and extends the last row. Enter moves to the same column in the next row, adding a row at the bottom. Shift+Enter inserts a line break inside the current cell. Backspace at the first character and Delete at the last character retain cell boundaries.

| Left | Right |
| :--- | ---: |
| alpha | beta |
| first<br>second | last |

## Lists and task state

- Parent
  - Child
- Sibling

7) Ordered start
8) Next item

- [ ] Unchecked task
- [x] Checked task

Toggle a task, edit surrounding text, then undo. The checkbox's current state must survive synchronization even when the browser changes its property without changing its HTML attribute.

### List ranges and continuation lines

- alpha
  - This child is inside a selection from alpha to beta.
- beta
  - This child follows the selection and should remain.
- omega

Select from after `al` in alpha to after `be` in beta. Delete produces one `alta` item with beta's child. Enter produces separate `al` and `ta` items. Typing `q` produces `alqta`. Repeat with a backward selection and undo.

- First item
- Second item
  Continuation text
- Last item

Tab in the continuation indents its entire item. Shift+Tab promotes it. Enter in the middle of the continuation makes its suffix a new item head. Shift+Enter in an item head starts a continuation; typing and undo should keep the caret on that line.

## Surrounding source and inline examples

Setext title
============

An __untouched strong span__, *emphasis*, `inline code`, a [reference link][sample-reference] and a footnote[^sample-note] provide surrounding source to preserve during code edits. Inline math such as $x^2 + y^2$ and [[Sample note]] retain each product's existing behavior.

```text
Edit only this body while checking the surrounding source spelling.
```

[sample-reference]: https://example.com/path 'Reference title'

[^sample-note]: A footnote definition retained alongside the edited code.

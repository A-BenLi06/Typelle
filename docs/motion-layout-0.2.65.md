# Typelle 0.2.65 motion and responsive layout review

The review covered the Windows 10 x64 Debug host and browser editor. The UWP tests used a separate package identity and a disposable workspace. The desktop imposed a minimum client width of 500 effective pixels during resizing. Smaller widths were exercised in Chromium.

## Findings and retest

| Area | Reproduction | Result |
| --- | --- | --- |
| Resize while editing | Dispatch 12 resize events before the next frame. Resize across the two-sidebar breakpoint and change zoom. | Editor dimensions now settle by the next frame. The gutter shares the same update instead of starting a timer for every event. |
| Settings categories | Open the compact category drawer, resize several times, widen past 720 effective pixels and return to compact mode. | Five consecutive narrow resizes preserved the drawer. Widening docked the categories. Returning to compact mode started closed. Selecting a category closed the drawer normally. |
| Navigation | Open the outline at a window width of 580, resize through 588, 625, 950 and back to 580, then press the toggle. | The pane stayed expanded through overlay and docked modes. Explicit collapse restored the 48-pixel rail. |
| Command palette | Open at an outer size of 588 by 340 and rapidly open and close three times. | Smaller margins made six complete rows visible instead of four. Search, close and the footer remained visible. The palette reopened normally. |
| Find and replace | Open Find in a narrow window, widen to 930 and shrink to 542. | The search field remained accessible in both docked and overlay mode. |
| Motion preferences | Emulate reduced motion and independently send the disabled host setting to the browser editor. | Both paths suppressed CSS transitions. Native entrance animations release their values after completion and stop on close. |

Windows issued automatic pane close requests on both sides of the layout pass. The host ignores these requests during the first 180 ms after a resize and after a pane has docked. A pointer press or key press clears the resize guard. Explicit pane closes remain available.

## Coverage

- Inspected the editor, menu, sidebar, Preferences, shortcuts, About and command palette on Windows. The temporary package was removed after testing.
- Passed `run-ui-layout.mjs`, `run-native-shell.mjs`, `run-smoke-cdp.mjs`, `run-document-windows.mjs` and `run-editor-gestures.mjs` under `tests/`. The layout suite exercises all eight zoom choices from 75% to 200%, Chinese and English controls, light and dark layouts, and viewports down to 320 by 260.
- Verified release metadata, asset tokens and unsigned x64 Debug packaging. The review did not change system accessibility settings, measure GPU frame times, or test a physical touch keyboard or other CPU architectures.

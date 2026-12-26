# Design exports

Approved boards, one folder per area. Build screens from these files, not from Paper (file "DrillMap · Design",
`01M3Q7R5SFFG7M27V23S82A5VD`). File names say the screen, the state, and the width.

- A `.jsx` file is reference markup. Translate it into the app's components and Tailwind classes; do not paste it in.
- A screen board wins over a `design-system/` board. A newer folder wins over an older one, as the table shows.
- Names, dates, prices, and numbers on a board are sample data. Files named `worst`, `long-data`, or `data-*` hold test
  data. The code and the approved legal text decide what the app shows.
- `research/<area>/`, where an area has one, holds its brief and its motion rows.
- The briefs, motion rows, and boards are dated records. The shipped code may have moved on.

| Folder | Replaced by |
| --- | --- |
| `accounts/` Login and Signup boards | `password-sign-in/` |
| `landing-page/` colors and scroll motion | `landing-colors-scroll/`; copy and layout stay |
| `onboarding/` | `onboarding-redesign/` |
| `this-week/` and the signed-in frame | `this-week-redesign/` |
| `payments/this-week-held-*` | Nothing. Removed by #1086. |

`design-system/05-foundations.png` shows an old exit curve. Its `.jsx` shows the current one, `--ease-out-strong`.

## Owner choices that win over the spec's text

- Login messages say "Log in", not "Sign in".
- "Continue with Google" is a white button with a gray border. The black button is the password form's submit.
- Signup's Terms box applies to the email signup only. Pressing the Google button counts as agreement, and a line under
  it says so.
- The "password too long" message gives no byte count.
- An Admin signs in with Google only, so Account deletion for an Admin has no password board.

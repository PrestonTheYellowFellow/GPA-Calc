# GPA Calculator (Stratos Mod)

A small [Stratos](https://stratos.sidagrawal.com/) side-panel mod for tracking courses and calculating GPA, aligned with the Wilton High School 2026-27 Program of Studies.

## Grading and credit rules (Wilton High School)

- **Credits:** `1.0` for a full-year course, `0.5` for a one-semester course. No 3-credit courses.
- **Grades:** A (4.0), A- (3.7), B+ (3.3), B (3.0), B- (2.7), C+ (2.3), C (2.0), C- (1.7), D+ (1.3), D (1.0), D- (0.7), F (0.0), and P (Pass).
- **Pass/No Record:** `P` earns course credit but is **excluded from the GPA** (only grades A through F are computed in the GPA). The panel shows pass credits separately.
- **Non-courses:** Study halls, frees/free periods, lunch, homeroom, and unassigned slots are not courses, are excluded from photo/PowerSchool detection, and are removed from saved courses on load so they never affect GPA. Real courses such as *Independent Study* are kept.

## Features

- **Course tracking:** add, edit, and remove courses (name, 1.0/0.5 credits, grade).
- **Instant GPA:** GPA and GPA credits update automatically and are saved in mod storage.
- **Photo scan (best effort):** take/choose a photo of your grades and extract letter grades on-device using OCR.
- **PowerSchool sync (best effort):** sign in to PowerSchool in a tab, open your grades/GPA page, then click **Sync from active tab** to detect GPA/courses from the page you're already viewing.
- **Clean UI:** minimal side-panel design with subtle press animations and light/dark mode support.

## Files

- `mod.json` — mod manifest
- `main.js` — Stratos mod logic (storage, panel messages, PowerSchool page read)
- `panel.html` — side panel UI
- `icon.svg` — panel icon

## Install / Test in Stratos (Developer Mode)

1. Open **Settings > Mods** in Stratos.
2. Enable **Developer mode**.
3. Click **Load folder…** and select this folder.
4. Open the mod from the mods/puzzle panel, or press **Ctrl+Shift+G**.
5. After making changes, click **Reload** in Developer mode.

## How to use

### Manual entry
1. Enter a course name, credits, and grade.
2. Click **Add course**.
3. Edit or remove courses in the list. Your GPA updates automatically.

### Scan a grades photo
1. Click **Choose photo** (or take a photo on supported devices).
2. Click **Extract grades**.
3. Review the detected GPA/courses and click **Add detected courses**.
   - **Replace my courses** clears old saved entries first if your list has junk from an earlier scan.
   - Detections are capped at 12 courses and deduplicated by course name, so repeated scans will not pile up 40+ entries.

Notes:
- Photo extraction is best-effort. Clear, cropped, well-lit images work best.
- The first scan loads the OCR library (Tesseract.js) from the jsDelivr CDN, so it needs an internet connection.
- On load, invalid saved courses (including study halls and frees) are removed automatically and wrong credit values (such as 3) are corrected to 1.0/0.5 (a notice tells you how many).

### PowerSchool sync
1. Sign into PowerSchool yourself in a Stratos tab.
2. Open the page where your GPA/grades are visible.
3. Open this mod's panel and click **Sync from active tab**.

Notes:
- This reads the active tab you are already viewing. It does **not** store your PowerSchool password.
- PowerSchool layouts vary by school/district, so detection may not work on every page. If it misses, use manual entry or photo scan.

## Privacy

- Course data is saved locally using Stratos mod storage (`stratos.storage`).
- PowerSchool sync reads text from the active tab only when you click the sync button.
- Photo OCR runs in the panel. The OCR library is downloaded from a CDN on first use.

## Development notes

- Built for Stratos mods (see the [Stratos mod developer guide](https://stratos.sidagrawal.com/developers)).
- No build step required. The mod is plain HTML/CSS/JS.

## License

Add a license if you plan to publish/share this mod publicly.

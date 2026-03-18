# 95459

**Work the 9-5. Live the 5-9.**

A Chrome extension that helps you protect your evening time.

## Features

- **Morning Check-in:** Set one intention for your day
- **Log-off Ritual:** When work hours end, set one thing you want to do for yourself
- **Micro-actions:** Break your evening intention into tiny, achievable steps
- **Gentle Reminders:** Non-judgmental prompts every 20 minutes
- **Tired Brain Mode:** After 3 dismissals, offers a breathing exercise
- **Bedtime PiP:** Picture-in-Picture reminder when it's time to sleep
- **4-Second Delay:** Buttons have a delay to encourage mindful choices

## Installation

### From Source (Developer Mode)

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions`
3. Enable "Developer mode" (toggle in top right)
4. Click "Load unpacked"
5. Select the `95459` folder

### Generate Icons (Optional)

The extension includes placeholder icons. To generate nicer icons:

```bash
npm install canvas
node scripts/generate-icons.js
```

Or run the shell script:

```bash
./scripts/create-placeholder-icons.sh
```

## Usage

1. **First Launch:** The extension will show a morning check-in overlay
2. **Set Your Schedule:** Configure your log-off time and bedtime in Settings
3. **Morning:** Enter your intention for the day
4. **Log-off Time:** Enter what you want to do for yourself in the evening
5. **Evening:** Floating bubble shows your task; prompts appear every 20 minutes
6. **Bedtime:** PiP window gently reminds you it's time for rest

## Project Structure

```
95459/
├── manifest.json           # Chrome extension manifest (MV3)
├── src/
│   ├── background/         # Service worker & state management
│   ├── content/            # Content scripts & overlays
│   ├── popup/              # Extension popup UI
│   ├── settings/           # Options page
│   ├── onboarding/         # First-run experience
│   ├── pip/                # Picture-in-Picture controller
│   ├── audio/              # Audio manager & voiceovers
│   └── shared/             # Shared utilities & constants
├── assets/
│   └── icons/              # Extension icons
└── scripts/                # Build & utility scripts
```

## State Machine

```
NOT_STARTED → MORNING_PENDING → WORK_HOURS → LOGOFF_PENDING → EVENING_ACTIVE → BEDTIME → SLEEP
                     ↑                                                                      |
                     └──────────────────────────────────────────────────────────────────────┘
                                              (new day)
```

## Technical Notes

- **Manifest V3:** Uses modern Chrome extension APIs
- **Shadow DOM:** Overlays use closed shadow DOM for style isolation
- **ES Modules:** Background service worker uses ES modules; content scripts use bundled code
- **No Build Step:** Works directly without webpack/bundler

## Sister Product

**478** — A meditation/stargazing new tab extension (named for 4-7-8 breathing technique). Same brand family with meaningful digit names.

## License

MIT

---

*"Almost everything will work again if you unplug it for a few minutes, including you."* — Anne Lamott

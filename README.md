# TaskFlow (A Digital Android app)

**Organize your day. Track your progress. Stay connected.**

TaskFlow is a full-stack productivity platform for managing tasks, reusable templates, personal notes and progress analytics. Its Android application additionally provides private, connection-based messaging with local SQLite storage and a MongoDB-backed server.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black) ![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js-Backend-339933?logo=nodedotjs&logoColor=white) ![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white) ![Android](https://img.shields.io/badge/Android-Capacitor-3DDC84?logo=android&logoColor=white) ![SQLite](https://img.shields.io/badge/SQLite-Local%20storage-003B57?logo=sqlite) ![Socket.IO](https://img.shields.io/badge/Socket.IO-Realtime-010101?logo=socketdotio)

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Technology stack](#technology-stack)
- [System architecture](#system-architecture)
- [Android messaging](#android-messaging)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Android Studio workflow](#android-studio-workflow)
- [API reference](#api-reference)
- [Data model](#data-model)
- [Deployment](#deployment)
- [Testing and troubleshooting](#testing-and-troubleshooting)
- [Security and privacy](#security-and-privacy)
- [Roadmap](#roadmap)
- [Contributing](#contributing)

## Overview

TaskFlow brings everyday productivity tools into a single account. The website focuses on productivity, while the Android app is designed to combine productivity with local-first messaging. Both clients share the same productivity backend and user accounts.

**Development status:** Android-only chat separation is the current Phase 1 migration. This README describes the intended post-migration build configuration, including the session and PWA adapter fixes. The latest uploaded baseline predates those fixes; successful production builds and device tests must still be confirmed. Android offline recovery and receipt reliability are under active development.

## Features

| Feature | Website | Android |
|---|---|---|
| Registration, login, email verification and password recovery | Yes | Yes |
| Profile management and profile image | Yes | Yes |
| Task management | Yes | Yes |
| Reusable task templates | Yes | Yes |
| Personal notes | Yes | Yes |
| Productivity analytics | Yes | Yes |
| Task reminders | Browser/PWA support | Native notification integration; verify on device |
| User connections and private chat | Excluded in Phase 1 | Yes |
| Local chat database | None in new build | SQLite |
| Real-time chat and recovery | None in new build | Socket.IO and REST |

### Productivity

- Create, edit, complete and delete tasks with descriptions, categories, priorities, dates and time ranges.
- Organize tasks by Work, Study, Health and Personal categories.
- Save reusable templates and create independent tasks from them.
- Create and organize notes with colors, pinned, favorite and archived states.
- View completion rates, category distributions and weekly activity through charts.
- Schedule task reminders, subject to platform permissions and lifecycle behavior.

### Accounts

- Email/password authentication with JWT-protected APIs.
- Email OTP verification and password-reset workflow using Brevo.
- Profile completion, personal information and profile image upload using Cloudinary.
- Password changes and authenticated user search.

### Android messaging

- Search users, send connection requests, accept or reject requests, and manage blocked users.
- Exchange one-to-one text messages using Socket.IO and REST APIs.
- Store chat history locally with SQLite and persist server messages in MongoDB.
- Track pending, sent, delivered, read and failed states.
- Recover messages after reconnecting using history and incremental synchronization mechanisms.

These messaging mechanisms exist in the source, but offline delivery and receipt behavior are not yet certified reliable in every scenario. End-to-end encryption, group messaging and background push delivery are not claimed as implemented.

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, CSS |
| UI and charts | React Icons, Framer Motion, React Hot Toast, Chart.js |
| HTTP | Axios, Express 5 |
| Backend | Node.js, CommonJS, Mongoose 9 |
| Main database | MongoDB Atlas |
| Authentication | JWT, bcryptjs |
| Email | Brevo |
| Media | Cloudinary, Multer |
| Realtime | Socket.IO 4 |
| Android | Capacitor 8, Android Studio, Gradle |
| Local chat database | @capacitor-community/sqlite |
| Notifications | Capacitor Local Notifications, browser/PWA integration |
| Website PWA | vite-plugin-pwa |
| Deployment | Vercel (frontend), Render (backend), MongoDB Atlas |

## System architecture

```mermaid
flowchart TD
    W[Website: productivity only] -->|HTTPS REST| B[Node.js / Express]
    A[Android: productivity and chat] -->|HTTPS REST| B
    A <-->|Socket.IO| S[Chat socket server]
    A <--> L[(Local SQLite)]
    S --> M[(MongoDB Atlas)]
    B --> M
    B --> E[Brevo email]
    B --> C[Cloudinary images]
```

The React codebase is shared, but platform-specific aliases select the chat, session and PWA implementations at build time. The website must not initialize the chat socket or include Android chat entry points. Android uses the existing native SQLite integration. The backend remains shared; removing website chat UI does not itself enforce device-only API access.

| Build target | Command | Output | Chat | PWA |
|---|---|---|---|---|
| Website | `npm run build` | `dist/` | Excluded | Enabled |
| Android | `npm run build:android` | `dist-android/` | Included | Disabled |

## Android messaging

### Local-first design

SQLite is an embedded relational database on the Android device, not MySQL. MongoDB is the authoritative server database. The intended design is inspired by WhatsApp's user experience, not a reproduction of its proprietary architecture.

```mermaid
flowchart LR
    UI[Chat UI] <--> DB[(SQLite)]
    DB <--> SY[Sync and recovery]
    DB <--> OB[Outgoing message queue]
    SY <--> API[REST / Socket.IO]
    OB <--> API
    API <--> MG[(MongoDB)]
```

The target send flow is: generate a stable client message ID, persist the pending message locally, transmit when connected, persist on the server, reconcile the server response, and update delivery/read receipts. Incoming messages should be committed to SQLite before acknowledging delivery. Retries should reuse the original client ID to avoid duplicates.

Existing source includes message IDs, client message IDs, sequence-based changes, timestamp-based legacy recovery, paginated history and a recovery module. A durable outbox, atomic cursor updates, reliable receipt reconciliation and account-wide recovery require further validation or implementation.

| Status | Intended meaning |
|---|---|
| Pending | Saved locally; awaiting server confirmation |
| Sent | Server accepted the message |
| Delivered | Recipient device acknowledged receipt |
| Read | Recipient acknowledged reading |
| Failed | Send attempt failed; retry may be needed |

Local history should remain available without connectivity after authentication has been established. Offline cold-start authentication, reinstall recovery and multi-device behavior require explicit testing. Do not clear SQLite or MongoDB to troubleshoot routine sync failures.

## Project structure

```text
TaskFlow/
├── backend/
│   ├── config/             # MongoDB and Cloudinary configuration
│   ├── controllers/        # Auth, users, tasks, notes, connections, messages
│   ├── middleware/         # Authentication and profile upload
│   ├── models/             # User, Task, Note, Connection, Message, ChatSyncCounter
│   ├── routes/             # Express REST routes
│   ├── services/           # Brevo and message persistence
│   ├── socket/             # Socket.IO server
│   ├── utils/              # OTP and reset-token helpers
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── android/            # Capacitor native Android project
│   ├── public/             # Static assets
│   ├── src/
│   │   ├── components/     # Shared UI and Android chat components
│   │   ├── context/        # Auth, tasks, notes, templates
│   │   ├── pages/          # Productivity, account and Android chat screens
│   │   ├── platform/       # Platform adapters (Phase 1)
│   │   ├── services/       # API, socket, sync and recovery
│   │   │   └── chatStorage/ # SQLite adapter and storage interface
│   │   ├── styles/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── tests/              # Chat recovery tests
│   ├── capacitor.config.json
│   ├── vite.config.js
│   └── package.json
└── README.md
```

Phase 1 removes the unused `pages/Chat.jsx` and browser-specific `indexedDbStorage.js`, but retains `ChatPage.jsx`, Android SQLite, chat services and all backend chat models/routes. The platform folder should include `chat.web.jsx`, `chat.android.jsx`, `session.web.js`, `session.android.js`, `pwa.web.js` and `pwa.android.js`.

## Getting started

### Prerequisites

- Git, npm and a Node.js version compatible with Vite 8 and Capacitor 8 (Node.js 22.12+ or a compatible newer LTS is recommended).
- MongoDB Atlas database and connection URI; use a replica-set deployment for transactional sequence allocation.
- Brevo account and verified sender; Cloudinary account for profile uploads.
- Android Studio with a compatible JDK, Gradle tooling and Android SDK 36 for native development. The uploaded project declares minimum SDK 24 and target SDK 36.

Clone your repository using its actual Git URL:

```powershell
git clone <your-repository-url>
cd TaskFlow
```

### Start the backend

```powershell
cd backend
npm ci
# Create .env using the configuration below.
npm run dev
```

Default backend: `http://localhost:5000`. Open `/` to check that the server responds.

### Start the website

In a separate terminal from the repository root:

```powershell
cd frontend
npm ci
# Create .env using the configuration below.
npm run dev
```

Default Vite development URL: `http://localhost:5173`.

## Environment variables

Create `backend/.env` (example values only):

```dotenv
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>/taskflow
JWT_SECRET=<long-random-secret>
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
BREVO_API_KEY=<brevo-api-key>
BREVO_SENDER_EMAIL=<verified-sender-email>
BREVO_SENDER_NAME=TaskFlow
CLOUDINARY_CLOUD_NAME=<cloud-name>
CLOUDINARY_API_KEY=<api-key>
CLOUDINARY_API_SECRET=<api-secret>
```

Create `frontend/.env`:

```dotenv
VITE_API_URL=http://localhost:5000
```

`VITE_API_URL` is the backend origin, without `/api`; the Axios client appends `/api` itself and the socket client uses the origin directly. Use a reachable HTTPS backend for a physical Android device. Device localhost refers to the device itself, not your development PC. Configure backend CORS for the deployed website and Capacitor origin as appropriate. Never put server secrets in `VITE_` variables, which are bundled into client code.

## Android Studio workflow

After applying the Phase 1 platform adapters, confirm `frontend/capacitor.config.json` uses `webDir: "dist-android"` and retains the application ID `com.subham.taskflow`.

From the frontend directory:

```powershell
npm run build:android
Test-Path .\dist-android\index.html
npx cap sync android
npx cap open android
```

Only sync after the build exits successfully. In Android Studio, sync Gradle, select a physical device or emulator, and click Run. To distribute a build, use the Build menu to generate an APK or signed app bundle as appropriate. Debug APKs are normally generated under `frontend/android/app/build/outputs/apk/debug/`.

After changing React, JavaScript or CSS, rebuild the Android frontend and sync Capacitor again before running in Android Studio. Android Studio does not automatically rebuild Vite assets. Preserve the application ID and signing identity when installing an update over an existing app; uninstalling or clearing app data can erase local history.

## API reference

Base path: `/api`. Protected endpoints require `Authorization: Bearer <token>`. The following routes are taken from the uploaded backend source.

### Authentication and users

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Register account |
| POST | `/auth/verify-email` | Verify email OTP |
| POST | `/auth/resend-email-otp` | Resend verification OTP |
| POST | `/auth/login` | Authenticate |
| GET | `/auth/me` | Current account |
| POST | `/auth/forgot-password` | Initiate reset |
| POST | `/auth/verify-reset-otp` | Verify reset OTP |
| POST | `/auth/resend-reset-otp` | Resend reset OTP |
| POST | `/auth/reset-password` | Reset password |
| GET | `/users/search` | Search users |
| GET, PUT | `/users/profile` | Retrieve or update profile |
| POST | `/users/profile/image` | Upload profile image |
| PUT | `/users/change-password` | Change password |

### Productivity

| Method | Endpoint | Purpose |
|---|---|---|
| GET, POST | `/tasks` | List or create tasks |
| PUT, DELETE | `/tasks/:id` | Update or delete task |
| GET, POST | `/templates` | List or create templates |
| PUT, DELETE | `/templates/:id` | Update or delete template |
| POST | `/templates/:id/use` | Create task from template |
| GET, POST | `/notes` | List or create notes |
| PUT, DELETE | `/notes/:id` | Update or delete note |

### Connections and messages (Android client)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/connections` | List connections |
| POST | `/connections/request/:userId` | Send request |
| GET | `/connections/requests/incoming` | Incoming requests |
| GET | `/connections/requests/sent` | Sent requests |
| PUT | `/connections/:id/accept` | Accept request |
| PUT | `/connections/:id/reject` | Reject request |
| GET | `/connections/blocked` | Blocked users |
| PUT | `/connections/block/:userId` | Block user |
| DELETE | `/connections/block/:userId` | Unblock user |
| GET | `/messages/:userId` | History or incremental changes |
| POST | `/messages/:userId` | Send message |

Sequence recovery example: `GET /api/messages/<other-user-id>?afterSequence=0&limit=200`. The deployed backend must support the same sequence response contract as the Android client. Do not reset cursors simply to suppress protocol errors.

## Data model

| Model | Responsibility |
|---|---|
| User | Identity, credentials, verification and profile |
| Task | Tasks and reusable template records |
| Note | Personal note content and organization |
| Connection | User relationships, requests and blocks |
| Message | Sender, receiver, text, unique message identifiers, status, timestamps and sync sequence |
| ChatSyncCounter | Conversation sequence allocation |

SQLite stores local Android messages and supports local history queries. MongoDB stores server-side records. The server Message model currently stores normal message text; encryption at rest or TLS must not be confused with end-to-end encryption.

## Deployment

### Website — Vercel

Set root directory to `frontend`, build command to `npm run build`, output directory to `dist`, and configure `VITE_API_URL` with the production backend origin. Preserve SPA routing so direct navigation to productivity routes works. The website should not expose `/chat` in the new build.

### Backend — Render

Set root directory to `backend`, build command to `npm ci`, and start command to `npm start`. Configure the backend environment variables securely, allow the required client origins, and ensure MongoDB Atlas network access permits the service. Verify `/` and authenticated APIs after deployment. Use compatible client/server versions for sequence synchronization.

### Android distribution

Build `dist-android` against the production API, sync Capacitor, then generate the signed release using Android Studio. Keep signing keys and passwords outside version control. Test updates over the previous version before distribution.

## Testing and troubleshooting

Run from `frontend/`:

```powershell
npm run lint
node --test tests/chatRecovery.test.js
npm run build
npm run build:android
```

These are verification commands, not a claim that the current branch passes them.

| Symptom | Action |
|---|---|
| Missing `session.web.js` | Create both platform session adapters; web exports no-op socket functions, Android re-exports socket service functions. |
| Cannot resolve `virtual:pwa-register` | Use `@taskflow/pwa` alias with separate web and Android adapters; do not import the virtual module directly in shared main.jsx. |
| Capacitor cannot find `dist-android` | Run the Android build successfully before sync. |
| Chunk size warning | Optimize with code splitting later; this warning alone is not a build failure. |
| Invalid sequence response | Verify deployed backend version, HTTP response and cursor contract. |
| Device cannot connect | Check API origin, HTTPS, network reachability and CORS. |
| Old website still displays chat | Check deployment version and service-worker cache update. |
| npm audit warnings | Inspect `npm audit`; avoid forced breaking upgrades without testing. |

### Release checklist

- [ ] Website build succeeds and contains no chat entry points or socket initialization.
- [ ] Website login, tasks, templates, notes, analytics and profile work.
- [ ] Android build and Capacitor sync succeed.
- [ ] Android Studio installs an update without losing SQLite history.
- [ ] Android-to-Android online messaging works.
- [ ] Both directions of offline delivery work after reconnect.
- [ ] Sent, delivered and read receipts converge correctly.
- [ ] Duplicate retries do not create duplicate messages.
- [ ] App restart and resume recover missing messages.
- [ ] Notification permissions and reminders work on a physical device.

## Security and privacy

The source uses JWT authentication, password hashing and protected routes. Use HTTPS, strong JWT secrets, secure database credentials, restrictive CORS and authorized access to conversations. Do not commit `.env` files, signing keys, local databases or database journal files. Review OTP rate limits, token storage, upload validation, message authorization and dependency vulnerabilities before public release. Browser-side removal of chat is not an authorization boundary; Android-only API enforcement requires a separate server-side design. Existing browser chat data may persist until explicitly cleaned up.

## Roadmap

| Phase | Goal | Status |
|---|---|---|
| 1 | Separate website and Android builds; remove website chat | In progress / verification pending |
| 2 | SQLite-first Android repository and UI | Planned refinement |
| 3 | Durable inbox/outbox, retry and deduplication | Planned refinement |
| 4 | Reliable delivery and read receipts | Planned repair |
| 5 | Account-wide incremental recovery and gap detection | Planned |
| 6 | Native lifecycle and offline cold start | Planned refinement |
| 7 | Virtualized history and large-message-volume benchmarks | Planned |
| 8 | Push notifications and background recovery | Planned |
| 9 | End-to-end encryption and secure key storage | Planned |
| 10 | Android regression and release testing | Planned |

## Contributing

Create a feature branch, keep changes focused, test both build targets and document database migrations. For messaging changes, test online and offline scenarios in both directions using two Android accounts. Do not include secrets or real user messages in logs, screenshots or bug reports.

```powershell
git checkout -b feature/your-feature
# Make and test changes.
git add .
git commit -m "Describe your change"
git push origin feature/your-feature
```

## Author and license

Developed by Subham Mondal as an evolving full-stack productivity and Android messaging project.

The backend package metadata declares ISC; no project-wide license is asserted here. Add a root LICENSE file after choosing the intended distribution terms.

---

**TaskFlow — Productivity on the web & Android app. Productivity and conversations on Android.**

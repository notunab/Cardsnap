# CardSnap

Scan a visiting card, extract the details, and keep your contacts organized.

CardSnap reads the text on a visiting card (English, Hindi and Gujarati), fills in the contact fields for you, and saves the contact together with a photo of the card.

## Features

- **Scan from camera or upload** a card photo
- **Crop and rotate** the photo before reading it, with automatic card edge detection
- **Text extraction** with Tesseract.js, parsed into name, designation, company, phone, email and address
- **Review before saving**, so you can fix anything the scan got wrong
- **Contacts list** with search, edit and delete
- **Card photo saved with each contact**, tap to enlarge, and shown while editing
- **Save to phone**, exports a contact as a vCard to your phone's contacts
- **History** of scans and activity
- **Cloud storage** in Supabase (PostgreSQL), so contacts persist after closing the app

## Tech stack

| Part | Tools |
| --- | --- |
| Frontend | React, TypeScript, Vite, Lucide icons |
| OCR | Tesseract.js |
| Backend | ASP.NET Core Web API (.NET), Entity Framework Core, Npgsql |
| Database | Supabase (PostgreSQL) |
| Mobile (in progress) | Capacitor (Android) |

## Project structure

```
Cardsnap/
├── backend/CardSnap.Api/   # .NET API (contacts endpoints)
└── frontend/               # React + Vite app
    └── src/
        ├── pages/          # Home, Contacts, History, Settings
        ├── services/       # API calls, card cropping, vCard export
        └── components/
```

## Running it locally

You need Node.js, the .NET SDK, and a Supabase project.

### 1. Backend

```bash
cd backend/CardSnap.Api
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<your Supabase connection string>"
dotnet run --urls http://0.0.0.0:5051
```

The connection string is kept in user-secrets, so it is never committed to the repo.

### 2. Frontend

Create `frontend/.env.local`:

```
VITE_SUPABASE_URL=<your Supabase project URL>
VITE_SUPABASE_PUBLISHABLE_KEY=<your Supabase publishable key>
VITE_API_BASE_URL=http://localhost:5051
```

Then:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## Roadmap

- Cleaner automatic cropping with background removal
- Better accuracy for stylized and Hindi/Gujarati cards
- Android and iOS apps
- Hosted backend

## Notes

This is a learning project. Never commit `.env.local` or your database credentials.

# Logion - Ancient Greek Audio Timestamping Tool

## Overview

Logion is a web application for creating precise timestamps for Ancient Greek audio recordings. It enables scholars and students to map audio timelines to editable text with a three-level hierarchy: Sections (logical paragraph/speech chunks), optional Subsections (groupings within sections), and Lines (sentence-level segments). The tool supports synchronized playback, timestamp editing via hotkeys, and export functionality for TTS training data generation. Projects can be imported and exported via a portable `.logion.json` interchange format. Features include full section management (create with bulk text paste, rename, delete), subsection splitting, automatic line renumbering, and audio export for sections/subsections.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript, bundled with Vite
- **Routing**: Wouter for lightweight client-side routing
- **State Management**: TanStack React Query for server state and caching
- **UI Components**: shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS with custom CSS variables for theming
- **File Uploads**: Uppy library with AWS S3 presigned URL integration

### Backend Architecture
- **Runtime**: Node.js with Express
- **Language**: TypeScript compiled with tsx for development, esbuild for production
- **API Pattern**: RESTful JSON API endpoints under `/api/*`
- **Authentication**: Replit Auth integration using OpenID Connect with Passport.js
- **Session Management**: PostgreSQL-backed sessions via connect-pg-simple

### Data Storage
- **Database**: PostgreSQL with Drizzle ORM
- **Schema**: Four main tables - projects, sections, subsections, and lines with hierarchical relationships
- **Object Storage**: Google Cloud Storage integration for audio file uploads via Replit's sidecar service
- **Migrations**: Drizzle Kit for schema migrations stored in `/migrations`

### Key Data Models
- **Projects**: Container for one audio file with metadata (title, duration, storage key)
- **Sections**: Hierarchical text chunks with start/end timestamps and position ordering
- **Subsections**: Optional groupings within sections, with timestamps and position ordering
- **Lines**: Individual timestamped segments within sections (optionally within subsections), supporting review flags

### Authentication Flow
- Replit OIDC authentication with automatic user provisioning
- Session persistence in PostgreSQL sessions table
- Protected routes using `isAuthenticated` middleware

## External Dependencies

### Third-Party Services
- **Replit Auth**: OpenID Connect authentication provider
- **Google Cloud Storage**: Audio file storage via Replit's object storage sidecar (port 1106)
- **PostgreSQL**: Primary database (provisioned via Replit)

### Key NPM Packages
- **drizzle-orm/drizzle-kit**: Database ORM and migrations
- **@tanstack/react-query**: Async state management
- **@uppy/core + @uppy/aws-s3**: File upload handling with presigned URLs
- **passport + openid-client**: Authentication middleware
- **express-session + connect-pg-simple**: Session management

### Environment Variables Required
- `DATABASE_URL`: PostgreSQL connection string
- `SESSION_SECRET`: Secret for session encryption
- `ISSUER_URL`: OIDC issuer (defaults to Replit)
- `REPL_ID`: Replit environment identifier
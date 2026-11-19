# KnowSphere — AI-Assisted Organizational Knowledge & Intelligence Platform

> Transforming organizational information into accessible, searchable, and actionable knowledge.

KnowSphere is an AI-powered organizational knowledge management platform designed to centralize information, simplify knowledge discovery, and improve how employees access and share organizational knowledge.

Organizations often store valuable information across multiple documents, departments, and systems. Finding the right information at the right time can be difficult, leading to duplicated efforts, information silos, and inefficient decision-making.

KnowSphere aims to address these challenges by combining document management, AI-powered retrieval, semantic search, and role-based access control into a unified platform.

---

## Table of Contents

- [Overview](#overview)
- [Problem Statement](#problem-statement)
- [Objectives](#objectives)
- [Key Features](#key-features)
- [How It Works](#how-it-works)
- [Technology Stack](#technology-stack)
- [AI and Knowledge Retrieval](#ai-and-knowledge-retrieval)
- [Security and Access Control](#security-and-access-control)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Current Development Status](#current-development-status)
- [Future Scope](#future-scope)
- [Team](#team)
- [License](#license)

---

## Overview

KnowSphere provides a centralized environment where organizations can manage documents and retrieve relevant information using natural-language queries.

The platform allows authorized users to upload organizational documents, process their contents, and make the information accessible through an AI-powered Knowledge Assistant.

Instead of manually searching through lengthy documents, employees can ask questions in natural language and receive context-aware answers supported by relevant source citations.

The platform combines traditional keyword-based retrieval with semantic search to improve the discovery of organizational information while respecting department-level and role-based permissions.

---

## Problem Statement

Organizations generate and maintain large volumes of information in the form of reports, policies, guidelines, manuals, and internal documents.

However, several challenges affect the effective utilization of this knowledge:

- **Information Silos:** Knowledge is distributed across different departments and documents.
- **Difficult Information Retrieval:** Employees spend considerable time locating specific information.
- **Knowledge Accessibility:** Relevant information may not be easily accessible to employees who need it.
- **Information Duplication:** Similar information may exist across multiple documents.
- **Access Control Challenges:** Organizational information needs to be shared without compromising confidentiality.
- **Knowledge Dependency:** Employees may depend on specific individuals to locate information or understand organizational processes.

KnowSphere aims to address these challenges through AI-assisted knowledge discovery and structured information management.

---

## Objectives

- Develop a centralized platform for organizational knowledge management.
- Simplify document storage, processing, and information retrieval.
- Enable natural-language interaction with organizational documents.
- Improve information discovery through semantic and keyword-based search.
- Generate context-aware AI responses with supporting source citations.
- Maintain secure information access through role-based and department-level permissions.
- Create a foundation for future organizational knowledge intelligence capabilities.

---

## Key Features

### 1. Role-Based Dashboards and Access Control

- Separate dashboards based on user roles.
- Structured access to organizational information.
- Department-aware authorization.
- Protected application routes and backend APIs.

### 2. Document Management

- Upload and manage organizational documents.
- Support for PDF and DOCX document processing.
- Extract text from uploaded documents.
- Divide extracted content into smaller, meaningful chunks.
- Store document metadata and processed content in PostgreSQL.
- Manage original document files using private Supabase Storage.

### 3. AI Knowledge Assistant

- Ask questions about organizational documents using natural language.
- Retrieve relevant information from the available knowledge base.
- Generate context-aware answers using AI models.
- Display supporting document citations.
- Provide loading, error, and response states for a better user experience.

### 4. Semantic and Keyword Search

- Semantic retrieval using vector embeddings.
- Keyword-based information retrieval.
- Combined retrieval capabilities to improve relevant information discovery.
- Permission-aware retrieval to restrict results to authorized information.

### 5. AI Embedding Integration

- Integration with Gemini and OpenAI embedding providers.
- Provider fallback support.
- Convert document chunks and user queries into vector representations.
- Support similarity-based retrieval using PostgreSQL with pgvector.

### 6. Employee Quick-Ask Assistant

- Quick access to the AI Knowledge Assistant from the employee dashboard.
- Natural-language queries without manually navigating through documents.
- Cited responses based on accessible organizational knowledge.

---

## How It Works

The general document-to-answer workflow is:

1. **Document Upload:** An authorized user uploads a PDF or DOCX document.
2. **File Storage:** The original document is stored in private Supabase Storage.
3. **Text Extraction:** The backend extracts readable text from the uploaded document.
4. **Text Chunking:** Extracted content is divided into smaller chunks for efficient retrieval.
5. **Embedding Generation:** Text chunks are converted into vector embeddings using the configured AI embedding provider.
6. **Knowledge Storage:** Document metadata and processed content are maintained in PostgreSQL, with vector representations stored using pgvector.
7. **User Query:** An employee submits a natural-language question.
8. **Information Retrieval:** The system performs permission-aware semantic and keyword-based retrieval.
9. **AI Response:** Relevant information is provided to the AI model to generate a context-aware response.
10. **Source Citations:** The answer includes references to relevant source documents.

---

## Technology Stack

| Category | Technologies |
| --- | --- |
| Frontend | React.js, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Vector Search | pgvector |
| File Storage | Supabase Storage |
| AI Integration | Gemini API, OpenAI API |
| Authentication | JWT |
| Version Control | Git, GitHub |

---

## AI and Knowledge Retrieval

KnowSphere uses a retrieval-based approach to make organizational information accessible through natural-language questions.

### Document Processing

Uploaded documents are processed to extract their textual content. The extracted text is divided into smaller chunks to support efficient retrieval.

### Embedding Generation

Text chunks are transformed into vector embeddings, allowing the system to identify semantically related information rather than relying exclusively on exact keyword matches.

### Hybrid Retrieval

The platform combines semantic search and keyword-based retrieval to improve the discovery of relevant information.

### Retrieval-Augmented Generation (RAG)

Retrieved document content is used as context for AI-generated answers. Source citations help users trace responses back to the relevant organizational documents.

### Permission-Aware Retrieval

Search results are restricted according to the authenticated user's organizational and departmental access permissions.

---

## Security and Access Control

Security and controlled information sharing are important aspects of KnowSphere.

The platform incorporates:

- JWT-based authentication.
- Password hashing.
- Role-based access control.
- Protected backend APIs.
- Department-aware information access.
- Permission-filtered document retrieval.
- Private document storage.
- Authorization checks before accessing protected resources.

These mechanisms aim to ensure that employees can access relevant organizational knowledge without exposing restricted information.

---

## Project Structure

The project follows a frontend-backend separation.

```text
KnowSphere/
│
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── hooks/
│   │   ├── context/
│   │   ├── assets/
│   │   ├── App.tsx
│   │   └── main.tsx
│   └── package.json
│
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── utils/
│   │   └── index.ts
│   ├── prisma/
│   │   └── schema.prisma
│   └── package.json
│
└── README.md
```

> **Note:** This is an illustrative structure. Update it to match the actual directories and filenames in the repository.

---

## Getting Started

Follow these steps to run KnowSphere locally.

### Prerequisites

Ensure the following are installed:

- Node.js (LTS recommended)
- npm
- PostgreSQL
- Git
- A Supabase project
- Gemini API key and/or OpenAI API key

### 1. Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd KnowSphere
```

### 2. Install Frontend Dependencies

```bash
cd client
npm install
```

### 3. Install Backend Dependencies

Open another terminal:

```bash
cd server
npm install
```

### 4. Configure Environment Variables

Create the required `.env` files in the frontend and backend directories according to the [Environment Configuration](#environment-configuration) section below.

### 5. Configure the Database

Configure your PostgreSQL connection string in the backend environment.

Run the Prisma migrations:

```bash
npx prisma migrate deploy
```

Generate the Prisma Client:

```bash
npx prisma generate
```

> Use the migration command appropriate to your existing database setup. For a fresh development database, follow the project's actual migration workflow.

### 6. Start the Backend

```bash
cd server
npm run dev
```

### 7. Start the Frontend

In another terminal:

```bash
cd client
npm run dev
```

Open the local URL displayed by Vite in your browser.

> **Important:** Confirm the actual npm scripts in each `package.json` before using these commands. They may differ depending on the current project configuration.

---

## Environment Configuration

Create environment files locally. **Do not commit API keys, database passwords, or other secrets to GitHub.**

### Backend Environment (`server/.env`)

```env
PORT=5000

DATABASE_URL=your_postgresql_connection_string

JWT_SECRET=your_jwt_secret

SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
SUPABASE_BUCKET=knowsphere-documents

GEMINI_API_KEY=your_gemini_api_key
OPENAI_API_KEY=your_openai_api_key
```

### Frontend Environment (`client/.env`)

```env
VITE_API_URL=http://localhost:5000
```

> Environment variable names are examples. Use the exact names expected by the existing application.

### Security Note

- Never expose the Supabase service-role key in frontend code.
- Never commit `.env` files.
- Keep API credentials in backend environment variables.
- Use private storage and backend authorization for document access.

---

## Current Development Status

KnowSphere is an ongoing collaborative development project.

| Module | Status |
| --- | --- |
| Role-based dashboards and access control | Implemented |
| Document upload and storage integration | Implemented / In progress |
| Document text extraction and chunking | Implemented |
| AI embedding providers | Implemented |
| Gemini/OpenAI provider fallback | Implemented |
| Semantic and keyword search | Implemented |
| Permission-aware retrieval | Implemented |
| AI Knowledge Assistant | Implemented |
| Source citations | Implemented |
| Employee quick-ask assistant | Implemented |

> Update these statuses as development progresses and verify each integration before marking it complete.

---

## Future Scope

The platform can be extended with additional organizational knowledge intelligence capabilities, including:

- **Knowledge Gap Detection:** Identify frequently asked questions that cannot be answered using existing organizational documentation.
- **Duplicate Document Detection:** Identify duplicate and semantically similar documents.
- **Expert Finder:** Help employees discover colleagues with relevant organizational knowledge.
- **Organizational Decision Log:** Maintain a searchable record of important organizational decisions.
- **Knowledge Analytics:** Analyze document usage, search activity, and organizational knowledge trends.
- **Advanced Knowledge Discovery:** Improve how organizations identify, organize, and utilize their collective knowledge.

---

## Team

KnowSphere is being developed collaboratively as an academic team project.

The project focuses on combining full-stack development, database management, AI integration, and secure information retrieval to address real-world organizational knowledge management challenges.

---

## License

This project is currently developed for academic and educational purposes.

Add an appropriate open-source license if the team decides to distribute the project under one.

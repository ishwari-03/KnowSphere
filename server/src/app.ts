import express from 'express';
import cors from 'cors';
import authRoutes from './modules/auth/auth.routes';
import departmentsRoutes from './modules/departments/departments.routes';
import usersRoutes from './modules/users/users.routes';
import documentsRoutes from './modules/documents/documents.routes';
import aiRoutes from './modules/ai/ai.routes';
import knowledgeGapsRoutes from './modules/knowledge-gaps/knowledge-gaps.routes';
import { errorHandler } from './middleware/error.middleware';

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/departments', departmentsRoutes);
app.use('/api/v1/users', usersRoutes);
app.use('/api/v1/documents', documentsRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1/knowledge-gaps', knowledgeGapsRoutes);

// Direct /api route aliases
app.use('/api/documents', documentsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/knowledge-gaps', knowledgeGapsRoutes);

// Health check
app.get(['/api/health', '/api/v1/health'], (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use(errorHandler);

export default app;

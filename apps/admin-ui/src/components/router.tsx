import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './AppShell';
import KeysPage from '../pages/KeysPage';
import ConversationsPage from '../pages/ConversationsPage';
import ConversationDetailPage from '../pages/ConversationDetailPage';
import KBPage from '../pages/KBPage';
import ChatPage from '../pages/ChatPage';
import HealthPage from '../pages/HealthPage';

export function AppRoutes(): JSX.Element {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Navigate to="/keys" replace />} />
        <Route path="/keys" element={<KeysPage />} />
        <Route path="/conversations" element={<ConversationsPage />} />
        <Route path="/conversations/:id" element={<ConversationDetailPage />} />
        <Route path="/kb" element={<KBPage />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/health" element={<HealthPage />} />
        <Route path="*" element={<Navigate to="/keys" replace />} />
      </Route>
    </Routes>
  );
}

export function AppRouter(): JSX.Element {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

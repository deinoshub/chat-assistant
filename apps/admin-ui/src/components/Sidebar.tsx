import { NavLink } from 'react-router-dom';

const links = [
  { to: '/keys', label: 'API Keys' },
  { to: '/conversations', label: 'Conversations' },
  { to: '/kb', label: 'Knowledge Base' },
  { to: '/chat', label: 'Chat Playground' },
  { to: '/health', label: 'Service Health' },
];

export default function Sidebar(): JSX.Element {
  return (
    <nav className="sidebar" aria-label="Sidebar navigation">
      {links.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          className={({ isActive }) =>
            isActive ? 'sidebar-link active' : 'sidebar-link'
          }
        >
          {link.label}
        </NavLink>
      ))}
    </nav>
  );
}

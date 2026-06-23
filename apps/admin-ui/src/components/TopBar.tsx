import { useNavigate } from 'react-router-dom';
import { useRequest } from '../api/RequestContext';

export default function TopBar(): JSX.Element {
  const { baseUrl, clearAuth } = useRequest();
  const navigate = useNavigate();

  const handleSignOut = () => {
    clearAuth();
    navigate('/keys');
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
        {baseUrl ? baseUrl : 'No backend configured'}
      </div>
      <div className="topbar-right">
        <button onClick={handleSignOut}>Sign out</button>
      </div>
    </header>
  );
}

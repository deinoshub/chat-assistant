import { RequestProvider } from './api/RequestContext';
import { AppProviders } from './api/queryClient';
import { AppRouter } from './components/router';

export default function App(): JSX.Element {
  return (
    <RequestProvider>
      <AppProviders>
        <AppRouter />
      </AppProviders>
    </RequestProvider>
  );
}

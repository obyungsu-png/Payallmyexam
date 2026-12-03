import { RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { router } from './routes';
import { StoreProvider } from './data/store';

function App() {
  return (
    <StoreProvider>
      <RouterProvider router={router} />
      <Toaster
        position="top-center"
        richColors
        closeButton
        toastOptions={{ style: { fontFamily: 'inherit', fontSize: 14 }, duration: 4000 }}
        offset={16}
      />
    </StoreProvider>
  );
}

export default App;

import { createApi } from '@estante/shared';
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: (count, err) => (err as { status?: number }).status !== 401 && count < 2 },
  },
});

// La web usa la cookie de sesión; ante un 401 se borra el usuario y la app vuelve al login.
export const api = createApi({
  onUnauthorized: () => queryClient.setQueryData(['me'], null),
});

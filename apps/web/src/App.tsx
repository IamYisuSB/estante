import { Library } from './components/Library';
import { Login } from './components/Login';
import { useMe } from './lib/queries';

export function App() {
  const me = useMe();
  if (me.isPending) return null;
  if (me.isError)
    return (
      <div className="grid h-full place-items-center text-sm text-ink/60">
        No se puede conectar con el servidor. ¿Está la API arrancada?
      </div>
    );
  return me.data ? <Library user={me.data} /> : <Login />;
}

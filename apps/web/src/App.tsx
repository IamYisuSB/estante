import { Library } from './components/Library';
import { Login, ResetPassword, resetTokenInUrl, VerifyEmail, verifyTokenInUrl } from './components/Login';
import { useMe } from './lib/queries';

export function App() {
  const me = useMe();
  // Enlace de un correo para elegir contraseña (olvido o invitación).
  const resetToken = resetTokenInUrl();
  if (resetToken) return <ResetPassword token={resetToken} />;
  // Enlace de un correo para confirmar la dirección.
  const verifyToken = verifyTokenInUrl();
  if (verifyToken) return <VerifyEmail token={verifyToken} />;
  if (me.isPending) return null;
  if (me.isError)
    return (
      <div className="grid h-full place-items-center text-sm text-ink/60">
        No se puede conectar con el servidor. ¿Está la API arrancada?
      </div>
    );
  return me.data ? <Library user={me.data} /> : <Login />;
}

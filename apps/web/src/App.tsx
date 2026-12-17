import { lazy, Suspense, useEffect } from 'react';
import { CookieNotice } from './components/CookieNotice';
import { Library } from './components/Library';
import { Login, ResetPassword, resetTokenInUrl, VerifyEmail, verifyTokenInUrl } from './components/Login';
import { ShareScreen, sharedInUrl } from './components/ShareScreen';
import { useMe } from './lib/queries';
import { PUBLIC_SITE } from './lib/site';

// Va en un archivo aparte: en Docker la condición es falsa y el navegador nunca lo descarga.
const Landing = PUBLIC_SITE ? lazy(() => import('./components/Landing').then((m) => ({ default: m.Landing }))) : null;

/** Este navegador ya ha entrado alguna vez: sin sesión va a la pantalla de entrada, no a la portada. */
const KNOWN = 'estante:cuenta';

/** Portada solo para quien llega de nuevas a la dirección principal, no para la app instalada. */
const wantsLanding = () =>
  location.pathname === '/' &&
  !location.search &&
  !localStorage.getItem(KNOWN) &&
  !sessionStorage.getItem('estante:login-notice') &&
  !matchMedia('(display-mode: standalone)').matches;

export function App() {
  return (
    <>
      <Screen />
      {PUBLIC_SITE && <CookieNotice />}
    </>
  );
}

function Screen() {
  const me = useMe();
  const signedIn = !!me.data;
  useEffect(() => {
    if (PUBLIC_SITE && signedIn) localStorage.setItem(KNOWN, '1');
  }, [signedIn]);

  // Enlace de un correo para elegir contraseña (olvido o invitación).
  const resetToken = resetTokenInUrl();
  if (resetToken) return <ResetPassword token={resetToken} />;
  // Enlace de un correo para confirmar la dirección.
  const verifyToken = verifyTokenInUrl();
  if (verifyToken) return <VerifyEmail token={verifyToken} />;
  // Sin esperar a la API: quien llega de nuevas ve la portada al momento.
  if (Landing && !signedIn && wantsLanding())
    return (
      <Suspense fallback={null}>
        <Landing />
      </Suspense>
    );
  if (me.isPending) return null;
  if (me.isError)
    return (
      <div className="grid h-full place-items-center text-sm text-ink/60">
        No se puede conectar con el servidor. ¿Está la API arrancada?
      </div>
    );
  if (!me.data) return <Login />;
  // Enlace compartido desde otra app del móvil (app instalada, menú «Compartir»).
  const shared = sharedInUrl();
  if (shared) return <ShareScreen initial={shared} />;
  return <Library user={me.data} />;
}

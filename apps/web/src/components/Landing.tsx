import type { ReactNode } from 'react';
import library from '../assets/biblioteca.webp';
import popup from '../assets/extension-popup.webp';
import libraryDark from '../assets/oscuro.webp';
import { Brand } from './Brand';
import { LegalLinks } from './LegalLinks';
import { ThemeMenu } from './ThemeMenu';

const REPO = 'https://github.com/IamYisuSB/estante';
const RELEASES = `${REPO}/releases/latest`;

const link = 'underline decoration-accent decoration-2 underline-offset-[3px] hover:decoration-ink/40';
const big = 'h-11 px-5 text-[14.5px]';

/** Portada de la versión pública, para quien no ha entrado. */
export function Landing() {
  return (
    <div className="h-full overflow-y-auto">
      <header className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-3 px-5 md:px-8">
        <Brand />
        <nav className="flex items-center gap-2">
          <ThemeMenu />
          <a className="btn btn-ghost" href="/?entrar=1">
            Entrar
          </a>
          <a className="btn btn-primary hidden sm:inline-flex" href="/?crear=1">
            Crear cuenta
          </a>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-[1120px] px-5 pt-12 pb-12 md:px-8 md:pt-20">
          <h1 className="max-w-[760px] font-serif text-[40px] leading-[1.08] font-bold tracking-[-.02em] text-balance md:text-[64px]">
            Guarda la página ahora. Encuéntrala cuando haga falta.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink/65">
            Estante es un sitio para tus marcadores, con carpetas, etiquetas y un buscador que también mira en tus notas.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a className={`btn btn-primary ${big}`} href="/?crear=1">
              Crear cuenta gratis
            </a>
            <a className={`btn ${big}`} href="#extension">
              Ver la extensión
            </a>
          </div>
        </section>

        <div className="border-y border-ink/10 bg-sunk">
          <div className="mx-auto max-w-[1120px] px-5 py-8 md:px-8 md:py-12">
            <Shot light={library} dark={libraryDark} alt="Biblioteca de Estante: carpetas a la izquierda y marcadores en tarjetas" />
          </div>
        </div>

        <section className="mx-auto grid max-w-[1120px] gap-x-12 px-5 py-16 md:grid-cols-[300px_1fr] md:px-8 md:py-24">
          <h2 className="mb-6 font-serif text-[28px] leading-tight font-bold text-balance md:mb-0">Cada cosa en su balda</h2>
          <dl className="border-t border-ink/15">
            <Row title="Carpetas dentro de carpetas">
              Arrastra un marcador a su sitio. Al guardar, Estante te sugiere las etiquetas que ya usas en esa carpeta.
            </Row>
            <Row title="Busca por lo que recuerdes">
              Una palabra del título, de tu nota o de la frase que resaltaste.
            </Row>
            <Row title="Borra sin miedo">La papelera guarda lo que borres durante 30 días.</Row>
            <Row title="También en el móvil">
              En Android, instala la web como app y guarda enlaces desde el menú Compartir.
            </Row>
            <Row title="Llévatelo cuando quieras">
              Descarga tu biblioteca en un archivo que se importa en cualquier navegador, o borra la cuenta tú mismo.
            </Row>
          </dl>
        </section>

        <section id="extension" className="border-y border-ink/10 bg-sunk">
          <div className="mx-auto grid max-w-[1120px] items-center gap-12 px-5 py-16 md:grid-cols-[1fr_320px] md:px-8 md:py-24">
            <div>
              <h2 className="font-serif text-[28px] leading-tight font-bold text-balance md:text-[36px]">
                Un clic desde la página que estás leyendo
              </h2>
              <p className="mt-4 max-w-[500px] leading-relaxed text-ink/65">
                La extensión guarda la pestaña con su carpeta, tus etiquetas y el texto que tengas seleccionado. Si la página
                ya está en tu estante, el icono lo marca.
              </p>
              <p className="mt-4 max-w-[500px] leading-relaxed text-ink/65">
                Esa comprobación se hace en tu navegador. Las páginas que visitas y no guardas no nos llegan.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
                <a className={`btn ${big}`} href={RELEASES}>
                  Descargar la extensión
                </a>
                <span className="text-[13px] text-ink/55">Chrome, Edge y Firefox</span>
              </div>
            </div>
            <img
              src={popup}
              alt="Ventana de la extensión para guardar una página, con carpeta, etiquetas y nota"
              width={720}
              height={1120}
              loading="lazy"
              className="mx-auto h-auto w-full max-w-[300px] rounded-md border border-ink/20 shadow-[3px_3px_0_rgba(10,10,10,.08)]"
            />
          </div>
        </section>

        <section className="mx-auto grid max-w-[1120px] gap-x-12 gap-y-6 px-5 py-16 md:grid-cols-2 md:px-8 md:py-24">
          <div>
            <h2 className="font-serif text-[28px] leading-tight font-bold text-balance">Gratis, sin anuncios ni seguimiento</h2>
            <p className="mt-4 max-w-[460px] leading-relaxed text-ink/65">
              Es un proyecto personal. Para que llegue para todos hay un máximo de cuentas y de marcadores en cada una.
            </p>
            <a className={`btn btn-primary mt-7 ${big}`} href="/?crear=1">
              Crear cuenta gratis
            </a>
          </div>
          <div className="md:border-l md:border-ink/15 md:pl-12">
            <h3 className="font-serif text-xl font-bold">¿Prefieres tenerlo en tu servidor?</h3>
            <p className="mt-3 max-w-[460px] leading-relaxed text-ink/65">
              El código es público y se instala con Docker. La misma extensión funciona con los dos.
            </p>
            <a className={`mt-4 inline-block text-[14.5px] font-medium ${link}`} href={REPO}>
              Ver cómo se instala
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink/10">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-6 gap-y-3 px-5 pt-8 pb-28 text-[13px] text-ink/60 md:px-8">
          <LegalLinks />
          <a className="hover:text-ink hover:underline" href={REPO}>
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-1 border-b border-ink/15 py-5 sm:grid-cols-[220px_1fr]">
      <dt className="font-semibold">{title}</dt>
      <dd className="leading-relaxed text-ink/65">{children}</dd>
    </div>
  );
}

/** Captura que acompaña al tema elegido. */
function Shot({ light, dark, alt }: { light: string; dark: string; alt: string }) {
  const cls = 'h-auto w-full rounded-md border border-ink/20 shadow-[4px_4px_0_rgba(10,10,10,.08)]';
  return (
    <>
      <img src={light} alt={alt} width={1600} height={1000} className={`${cls} dark:hidden`} />
      <img src={dark} alt={alt} width={1600} height={1000} loading="lazy" className={`${cls} hidden dark:block`} />
    </>
  );
}

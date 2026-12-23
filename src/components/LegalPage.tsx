import React, { useEffect, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import { Printer, Link2, Check } from "lucide-react";
import SubpageShell from "@/src/components/SubpageShell";
import { auth, googleProvider } from "@/src/lib/firebase";

const SECTIONS = [
  {
    id: "privacidad",
    title: "1. Política de Privacidad",
    paragraphs: [
      "En StreamFlow · AuraCine respetamos tu privacidad. Cuando inicias sesión con tu cuenta de Google, únicamente utilizamos tu nombre visible, foto de perfil y correo electrónico para identificar tu sesión, sincronizar tus favoritos, tu progreso de reproducción y tus interacciones en la comunidad.",
      "Tu correo electrónico nunca se muestra públicamente en el directorio de amigos, en el chat ni en las publicaciones. Los reportes de errores y sugerencias enviados desde Soporte solo son visibles para su autor y los administradores verificados.",
      "Puedes solicitar la eliminación de tus datos, publicaciones o cuenta en cualquier momento desde los ajustes de perfil o enviándonos un aviso en el apartado de Soporte.",
    ],
  },
  {
    id: "terminos",
    title: "2. Términos del Servicio",
    paragraphs: [
      "Al acceder y utilizar StreamFlow · AuraCine desde navegador web, dispositivo móvil, Smart TV o aplicación APK, aceptas utilizar el servicio de manera responsable y conforme a la normativa aplicable en tu país.",
      "StreamFlow se ofrece tal cual está disponible y puede recibir actualizaciones periódicas de diseño, rendimiento, compatibilidad con mandos y temas de temporada sin previo aviso.",
      "Nos reservamos el derecho de restringir temporalmente el acceso a funciones sociales (chat, sala general o publicaciones) cuando una cuenta incumpla las normas de convivencia o realice spam.",
    ],
  },
  {
    id: "contenido",
    title: "3. Normas de Comunidad y Contenido",
    paragraphs: [
      "Las publicaciones, comentarios y mensajes en la Sala General deben mantener un trato respetuoso hacia todos los usuarios. No se permite acoso, lenguaje de odio, suplantación de identidad ni enlaces maliciosos.",
      "Si compartes imágenes en tus publicaciones, asegúrate de que sean apropiadas para todo público y no incluyan información personal sensible.",
      "Los administradores pueden fijar publicaciones destacadas o retirar mensajes y publicaciones que incumplan estas normas.",
    ],
  },
  {
    id: "cookies",
    title: "4. Almacenamiento Local y Cookies",
    paragraphs: [
      "StreamFlow utiliza almacenamiento local del navegador (localStorage y caché PWA) para recordar tu tema de acento favorito, la celebración activa, el modo ahorro de datos y acelerar la carga inicial del catálogo.",
      "No utilizamos cookies de rastreo publicitario de terceros. Puedes borrar el almacenamiento local en cualquier momento desde la configuración de tu navegador.",
    ],
  },
  {
    id: "contacto",
    title: "5. Contacto y Soporte",
    paragraphs: [
      "Si tienes dudas sobre esta política, deseas reportar un problema técnico o solicitar ayuda con tu cuenta, visita el apartado de Soporte y Preguntas Frecuentes.",
    ],
  },
];

export default function LegalPage() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  const copySectionLink = async (id: string) => {
    try {
      const url = `${window.location.origin}${window.location.pathname}#${id}`;
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <SubpageShell
      active="legal"
      user={user}
      onSignIn={() => void signInWithPopup(auth, googleProvider)}
      onSignOut={() => void signOut(auth)}
    >
      <div className="space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/10 aura-reveal-up">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              Políticas de Privacidad y Términos del Servicio
            </h1>
            <p className="text-xs font-mono text-zinc-500">
              Última actualización: Diciembre 2026 · StreamFlow · AuraCine
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-4 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-white flex items-center justify-center gap-2 shrink-0 cursor-pointer print:hidden"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir o guardar PDF</span>
          </button>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sticky Anchor TOC */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 rounded-3xl bg-[#0a0a0c] border border-white/10 p-4 sm:p-5 space-y-2 print:hidden">
            <p className="text-xs font-bold text-zinc-400 px-2 pb-1">Índice</p>
            <nav className="space-y-1">
              {SECTIONS.map((sec) => (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className="block px-3 py-2.5 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white hover:bg-white/8 transition-colors"
                >
                  {sec.title}
                </a>
              ))}
            </nav>
            <div className="pt-3 mt-2 border-t border-white/10 px-2">
              <a
                href="./soporte.html"
                className="text-xs font-bold accent-solid-text hover:underline"
              >
                ¿Necesitas ayuda? Ir a Soporte
              </a>
            </div>
          </aside>

          {/* Editorial Content */}
          <article className="lg:col-span-8 space-y-8 max-w-[68ch]">
            {SECTIONS.map((sec) => (
              <section
                key={sec.id}
                id={sec.id}
                className="scroll-mt-24 pb-8 border-b border-white/8 last:border-b-0 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                    {sec.title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => copySectionLink(sec.id)}
                    title="Copiar enlace de esta sección"
                    aria-label="Copiar enlace"
                    className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer print:hidden"
                  >
                    {copiedId === sec.id ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Link2 className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {sec.paragraphs.map((p, idx) => (
                  <p key={idx} className="text-sm sm:text-[15px] text-zinc-300 leading-relaxed">
                    {p}
                  </p>
                ))}

                {sec.id === "contacto" && (
                  <div className="pt-2 print:hidden">
                    <a
                      href="./soporte.html"
                      className="inline-flex min-h-[44px] items-center px-5 rounded-xl accent-btn text-xs font-black"
                    >
                      Abrir Soporte y Reportes
                    </a>
                  </div>
                )}
              </section>
            ))}
          </article>
        </div>
      </div>
    </SubpageShell>
  );
}

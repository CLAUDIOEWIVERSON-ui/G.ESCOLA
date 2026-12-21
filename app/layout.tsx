import type { Metadata, Viewport } from 'next';
import './globals.css';
import { LanguageProvider } from '@/lib/i18n/LanguageContext';
import { UserProvider } from '@/lib/auth/UserContext';
import { Toaster } from 'sonner';
import { RouteHistoryTracker } from '@/components/BackButton';
import { CalculatorProvider } from '@/lib/calculator/CalculatorContext';
import { FloatingCalculator } from '@/components/FloatingCalculator';

export const metadata: Metadata = {
  title: 'SISTEMA DE GESTÃO ESCOLAR',
  description: 'Sistema completo de gerenciamento escolar',
};

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#ffffff',
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html
      lang="pt"
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700;800&family=EB+Garamond:ital,wght@0,400..800;1,400..800&family=Great+Vibes&family=Lora:ital,wght@0,400..700;1,400..700&display=swap"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                localStorage.removeItem('school_theme_mode');
                localStorage.removeItem('school_card_color_settings');
                document.documentElement.classList.remove('dark');
                document.documentElement.setAttribute('data-theme', 'light');
                document.documentElement.style.colorScheme = 'light';
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body suppressHydrationWarning className="antialiased min-h-screen bg-slate-50 text-slate-900 print:bg-white print:text-black">
        <LanguageProvider>
          <UserProvider>
            <CalculatorProvider>
              <RouteHistoryTracker />
              {children}
              <FloatingCalculator />
              <Toaster position="top-right" richColors closeButton />
            </CalculatorProvider>
          </UserProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}

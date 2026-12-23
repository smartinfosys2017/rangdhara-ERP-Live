'use client';

import { generalSettings } from '@/config/general.config';
import { Container } from '@/components/common/container';

export function Footer() {
  const currentYear = new Date().getFullYear();
  const appName = process.env.NEXT_PUBLIC_APP_NAME || "Rangdhara ERP";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "/";
  return (
    <footer className="footer">
      <Container>
        <div className="flex flex-col md:flex-row justify-center md:justify-between items-center gap-3 py-5">
          <div className="flex order-2 md:order-1  gap-2 font-normal text-sm">
            <span className="text-muted-foreground">{currentYear} &copy;</span>
            <a href={process.env.NEXT_PUBLIC_APP_URL || "/"} target="_blank" rel="noopener noreferrer" className="text-secondary-foreground hover:text-primary"  >
              {process.env.NEXT_PUBLIC_APP_NAME || "Rangdhara ERP"}
            </a>
          </div>
          <nav className="flex order-1 md:order-2 gap-4 font-normal text-sm text-muted-foreground">
            <a
              href={generalSettings.docsLink}
              target="_blank"
              className="hover:text-primary">

              Docs
            </a>
            <a
              href={generalSettings.purchaseLink}
              target="_blank"
              className="hover:text-primary">

              Purchase
            </a>
            <a
              href={generalSettings.faqLink}
              target="_blank"
              className="hover:text-primary">

              FAQ
            </a>
            <a
              href=""
              target="_blank"
              className="hover:text-primary">

              Support
            </a>
            <a
              href={generalSettings.licenseLink}
              target="_blank"
              className="hover:text-primary">

              License
            </a>
          </nav>
        </div>
      </Container>
    </footer>);

}
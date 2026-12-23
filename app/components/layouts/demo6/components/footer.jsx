'use client';

import { generalSettings } from '@/config/general.config';
import { Container } from '@/components/common/container';
import { useSettings } from '@/providers/settings-provider';
export function Footer() {
  const currentYear = new Date().getFullYear();
   const { getOption, settingsLoading } = useSettings();

  const companyName =  getOption('company.company_name') || 'Rangdhara Fabrics';
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "/";
  return (
    <footer className="footer">
      <Container>
        <div className="flex flex-col md:flex-row justify-center md:justify-between items-center gap-3 py-5">
          <div className="flex order-2 md:order-1 gap-2 font-normal text-sm">
            <span className="text-muted-foreground">{currentYear} &copy;</span>
            <a
              href={appUrl || "/"}
              target="_blank"
              className="text-secondary-foreground hover:text-primary">

              {companyName}.
            </a>
          </div>
          <nav className="flex order-1 md:order-2 gap-4 font-normal text-sm text-muted-foreground">
            {/* <a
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
              href="/"
              target="_blank"
              className="hover:text-primary">

              Support
            </a>
            <a
              href={generalSettings.licenseLink}
              target="_blank"
              className="hover:text-primary">

              License
            </a> */}
          </nav>
        </div>
      </Container>
    </footer>);

}
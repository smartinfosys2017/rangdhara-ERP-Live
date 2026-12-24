'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { addDays, format } from 'date-fns';
import { CalendarDays, ChevronDown, FileText, Download, Printer, FileSpreadsheet, Mail, MessageCircle, MessageCircleMore } from 'lucide-react';

import { useBodyClass } from '@/hooks/use-body-class';
import { useIsMobile } from '@/hooks/use-mobile';
import { useSettings } from '@/providers/settings-provider';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Footer } from './components/footer';
import { Header } from './components/header';
import { Sidebar } from './components/sidebar';
import { Toolbar, ToolbarActions, ToolbarHeading } from './components/toolbar';

const Demo6Layout = ({ children }) => {
  const isMobile = useIsMobile();
  const { setOption } = useSettings();
  const pathname = usePathname();

  const [date, setDate] = useState({
    from: new Date(2025, 0, 20),
    to: addDays(new Date(2025, 0, 20), 20)
  });

  useBodyClass(`
    [--header-height:60px]
    [--sidebar-width:270px]
    lg:overflow-hidden
    bg-muted!
  `);

  useEffect(() => {
    setOption('layout', 'demo6');
  }, [setOption]);

  return (
    <>
      <div className="flex grow">
        {!isMobile && <Sidebar />}

        {isMobile && <Header />}

        <div className="flex flex-col lg:flex-row grow pt-(--header-height) lg:pt-0">
          <div className="flex flex-col grow items-stretch rounded-xl bg-background border border-input lg:ms-(--sidebar-width) mt-0 lg:mt-[15px] m-[15px]">
            <div className="flex flex-col grow kt-scrollable-y-auto [--kt-scrollbar-width:auto] pt-5">
              <main className="grow" role="content">
                {!pathname.includes('/account') && !pathname.includes('/estimate-request') && !pathname.includes('/task') && (!pathname.includes('/employee') || pathname.includes('/employee-attendance-entry')) &&
                  <Toolbar>
                    <ToolbarHeading />
                    {!pathname.includes('/edit') && !pathname.includes('/add') && !pathname.includes('/documents') &&
                      <ToolbarActions>
                        <>
                          {["/unit", "/item_group", "/product_type", "/transaction_type", "/item_master", "/item_rate", "/issue_receipt", "/inventory_register", "/inventory_change_log", "/Holiday", "/hr/setup/holiday", "/BreakTime", "/Shift", "/Security", "/Position", "/Checklist", "/ContactCategory", "/EmployeeCandidate", "/QuestionnaireCategory", "/hr/questionnaire/questionnaire-group", "/QuestionnaireType", "/Question", "/machine-master", "/location", "/brand_manufacturer", "/production", "/production-item", "/department", "/payhead-type", "/payhead", "/attendance-entry-type", "/employee-attendance-entry", "/roles", "/users", "/permissions", "/documents", "/document-group", "/customers","/vendors", "/requisition_slip"].some(route => pathname.toLowerCase().includes(route.toLowerCase())) && (
                            <div className="flex items-center justify-end">
                              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                                {pathname !== '/production-report' && (
                                  <>
                                    <Button
                                      type="button"
                                      id="Print"
                                      variant="outline"
                                      className="w-full sm:w-auto"
                                    >
                                      <Printer className="mr-2 size-4" />
                                      Print
                                    </Button>
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <Button type="button" variant="outline">
                                          <FileSpreadsheet className="mr-2 size-4" />
                                          Export
                                          <ChevronDown className="ml-2 size-4" />
                                        </Button>
                                      </DropdownMenuTrigger>

                                      <DropdownMenuContent align="end">
                                        <DropdownMenuLabel>Export</DropdownMenuLabel>
                                        <DropdownMenuSeparator />

                                        <DropdownMenuItem
                                          onClick={() =>
                                            window.dispatchEvent(
                                              new CustomEvent("export", {
                                                detail: { format: "pdf" },
                                              })
                                            )
                                          }
                                        >
                                          <FileText className="mr-2 size-4" />
                                          Export as PDF
                                        </DropdownMenuItem>

                                        <DropdownMenuItem
                                          onClick={() =>
                                            window.dispatchEvent(
                                              new CustomEvent("export", {
                                                detail: { format: "csv" },
                                              })
                                            )
                                          }
                                        >
                                          <FileSpreadsheet className="mr-2 size-4" />
                                          Export as CSV
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                          onClick={() =>
                                            window.dispatchEvent(
                                              new CustomEvent("export", {
                                                detail: { format: "xlsx" },
                                              })
                                            )
                                          }
                                        >
                                          <FileSpreadsheet className="mr-2 size-4" />
                                          Export as XLSX
                                        </DropdownMenuItem>
                                        <DropdownMenuItem>
                                          <MessageCircle className="mr-2 size-4" />
                                          Send SMS
                                        </DropdownMenuItem>

                                        <DropdownMenuItem>
                                          <MessageCircleMore className="mr-2 size-4" />
                                          Send WhatsApp
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                    <Button
                                      type="button"
                                      id="Email"
                                      variant="outline"
                                      className="w-full sm:w-auto"
                                    >
                                      <Mail className="mr-2 size-4" />
                                      Email Report
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </>
                      </ToolbarActions>
                    }
                  </Toolbar>
                }

                {children}
              </main>

              <Footer />
            </div>
          </div>
        </div>
      </div>
    </>);

};

export { Demo6Layout };
export default Demo6Layout;
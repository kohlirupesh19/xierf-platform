'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { SafeLink } from './SafeLink';
import { useHoverMenu } from './useHoverMenu';

export interface JournalNavLink {
  key: string;
  label: string;
  href: string;
  openInNewTab?: boolean;
  children?: JournalNavLink[];
}

function renderLinkEl(
  item: JournalNavLink,
  className: string,
  onClick?: () => void,
) {
  return (
    <SafeLink href={item.href} openInNewTab={item.openInNewTab} onClick={onClick} className={className}>
      {item.label}
    </SafeLink>
  );
}

export function JournalSubNavMenu({
  journalAcronym,
  activeKey,
  coreItems,
  policyItems,
  customItems,
  policiesIndexHref,
}: {
  journalAcronym: string;
  activeKey: string;
  coreItems: JournalNavLink[];
  policyItems: JournalNavLink[];
  customItems: JournalNavLink[];
  policiesIndexHref: string;
}) {
  const { openMenu, closeMenu, toggleMenu, hoverProps } = useHoverMenu();
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        closeMenu();
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') closeMenu();
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [closeMenu]);

  const isPoliciesActive = activeKey === 'ethics' || activeKey === 'policies';
  const isMoreActive = activeKey === 'custom';

  return (
    <nav
      ref={navRef}
      aria-label={`${journalAcronym} navigation`}
      className="-mb-px flex items-center gap-0.5 overflow-x-auto pb-0.5 lg:flex-wrap lg:overflow-visible"
    >
      {coreItems.map((item) => {
        const isActive = item.key === activeKey;
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const menuId = `item-${item.key}`;

        if (!hasChildren) {
          return (
            <span key={item.key} className="shrink-0">
              {renderLinkEl(
                item,
                `inline-block whitespace-nowrap border-b-2 px-3 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.04em] transition-colors ${
                  isActive
                    ? 'border-navy-900 text-navy-950'
                    : 'border-transparent text-ink-muted hover:border-border-hairline hover:text-navy-900'
                }`,
              )}
            </span>
          );
        }

        return (
          <div
            key={item.key}
            className="relative shrink-0"
            {...hoverProps(menuId)}
          >
            <div className="flex items-center">
              {item.href && item.href !== '#' ? (
                renderLinkEl(
                  item,
                  `whitespace-nowrap border-b-2 py-2.5 pl-3 pr-1 font-sans text-xs font-semibold uppercase tracking-[0.04em] transition-colors ${
                    isActive
                      ? 'border-navy-900 text-navy-950'
                      : 'border-transparent text-ink-muted hover:border-border-hairline hover:text-navy-900'
                  }`,
                )
              ) : (
                <button
                  type="button"
                  onClick={() => toggleMenu(menuId)}
                  className="whitespace-nowrap border-b-2 border-transparent py-2.5 pl-3 pr-1 font-sans text-xs font-semibold uppercase tracking-[0.04em] text-ink-muted hover:text-navy-900"
                >
                  {item.label}
                </button>
              )}
              <button
                type="button"
                aria-expanded={openMenu === menuId}
                aria-label={`Toggle ${item.label} submenu`}
                onClick={() => toggleMenu(menuId)}
                className="border-b-2 border-transparent py-2.5 pl-0.5 pr-2 text-ink-muted hover:text-navy-900"
              >
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {openMenu === menuId && (
              <ul className="fixed left-4 right-4 z-50 mt-0 max-h-[65vh] overflow-y-auto rounded-[12px] border border-[#E5E5E5] bg-white p-1.5 shadow-[0_12px_32px_rgba(5,5,5,0.12)] lg:absolute lg:left-0 lg:right-auto lg:min-w-[16.5rem]">
                {item.href && item.href !== '#' && (
                  <li>
                    {renderLinkEl(
                      { ...item, label: `${item.label} Overview` },
                      'block rounded-[8px] border-b border-[#F0F0F0] px-3.5 py-2 font-sans text-xs font-bold uppercase tracking-[0.04em] text-[#050505] hover:bg-[#D8FD34]/40',
                      closeMenu,
                    )}
                  </li>
                )}
                {item.children!.map((child) => (
                  <li key={child.key}>
                    {renderLinkEl(
                      child,
                      'block rounded-[8px] px-3.5 py-2 font-sans text-sm text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]',
                      closeMenu,
                    )}
                    {/* Render level-3 nested children cleanly indented */}
                    {child.children && child.children.length > 0 && (
                      <ul className="ml-3 border-l border-[#E5E5E5] pl-2">
                        {child.children.map((grand) => (
                          <li key={grand.key}>
                            {renderLinkEl(
                              grand,
                              'block rounded-[8px] px-3 py-1.5 font-sans text-xs text-[#525252] hover:bg-[#F6F6F6] hover:text-[#050505]',
                              closeMenu,
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}

      {/* Dynamic Policies Dropdown (fallback mode when no custom DB nav tree is configured) */}
      {policyItems.length > 0 && (
        <div
          className="relative shrink-0"
          {...hoverProps('policies')}
        >
          <button
            type="button"
            aria-expanded={openMenu === 'policies'}
            onClick={() => toggleMenu('policies')}
            className={`inline-flex items-center gap-1 whitespace-nowrap border-b-2 px-3 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.04em] transition-colors ${
              isPoliciesActive
                ? 'border-navy-900 text-navy-950'
                : 'border-transparent text-ink-muted hover:border-border-hairline hover:text-navy-900'
            }`}
          >
            <span>Policies</span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {openMenu === 'policies' && (
            <ul className="fixed left-4 right-4 z-50 mt-0 max-h-[65vh] overflow-y-auto rounded-[12px] border border-[#E5E5E5] bg-white p-1.5 shadow-[0_12px_32px_rgba(5,5,5,0.12)] lg:absolute lg:left-0 lg:right-auto lg:min-w-[17rem]">
              <li>
                <Link
                  href={policiesIndexHref}
                  onClick={closeMenu}
                  className="block rounded-[8px] border-b border-[#F0F0F0] px-3.5 py-2 font-sans text-xs font-bold uppercase tracking-[0.04em] text-[#050505] hover:bg-[#D8FD34]/40"
                >
                  All Policies ({policyItems.length})
                </Link>
              </li>
              {policyItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={closeMenu}
                    className="block rounded-[8px] px-3.5 py-2 font-sans text-sm text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Dynamic More Dropdown (fallback mode) */}
      {customItems.length > 0 && (
        <div
          className="relative shrink-0"
          {...hoverProps('more')}
        >
          <button
            type="button"
            aria-expanded={openMenu === 'more'}
            onClick={() => toggleMenu('more')}
            className={`inline-flex items-center gap-1 whitespace-nowrap border-b-2 px-3 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.04em] transition-colors ${
              isMoreActive
                ? 'border-navy-900 text-navy-950'
                : 'border-transparent text-ink-muted hover:border-border-hairline hover:text-navy-900'
            }`}
          >
            <span>More</span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {openMenu === 'more' && (
            <ul className="fixed left-4 right-4 z-50 mt-0 max-h-[65vh] overflow-y-auto rounded-[12px] border border-[#E5E5E5] bg-white p-1.5 shadow-[0_12px_32px_rgba(5,5,5,0.12)] lg:absolute lg:right-0 lg:left-auto lg:min-w-[16rem]">
              {customItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={closeMenu}
                    className="block rounded-[8px] px-3.5 py-2 font-sans text-sm text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </nav>
  );
}

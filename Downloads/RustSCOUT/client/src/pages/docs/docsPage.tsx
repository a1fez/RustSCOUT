import React, { useRef, useState } from 'react';
import type { IconType } from 'react-icons';
import {
  LuRocket, LuSearch, LuLayoutGrid, LuFolder, LuRadar, LuUserRound, LuUsers,
  LuHistory, LuKeyRound, LuGauge, LuLifeBuoy, LuInfo, LuCheck, LuArrowRight,
  LuChevronLeft, LuChevronRight,
} from 'react-icons/lu';
import { useLang } from '../../i18n/LanguageContext';
import { DOCS, type DocBlock } from './docsContent';
import './docsPage.css';

interface DocsPageProps {
  onNavigate?: (page: string) => void;
}

const SECTION_ICONS: Record<string, IconType> = {
  quickstart: LuRocket,
  modes: LuSearch,
  cards: LuLayoutGrid,
  folders: LuFolder,
  tracking: LuRadar,
  profile: LuUserRound,
  session: LuUsers,
  history: LuHistory,
  account: LuKeyRound,
  limits: LuGauge,
  troubleshooting: LuLifeBuoy,
};

const Block = ({ block }: { block: DocBlock }) => {
  switch (block.type) {
    case 'p':
      return <p className="docP">{block.text}</p>;
    case 'note':
      return (
        <div className="docNote">
          <LuInfo className="docNoteIcon" aria-hidden="true" />
          <p>{block.text}</p>
        </div>
      );
    case 'steps':
      return (
        <ul className="docSteps">
          {block.items.map((item, i) => (
            <li key={i}>
              <span className="docStepMark"><LuCheck aria-hidden="true" /></span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );
    case 'terms':
      return (
        <div className="docTerms">
          {block.items.map((it) => (
            <div className="docTerm" key={it.term}>
              <span className="docTermTitle">{it.term}</span>
              <p className="docTermText">{it.text}</p>
            </div>
          ))}
        </div>
      );
    case 'legend':
      return (
        <div className="docLegend">
          {block.items.map((it) => (
            <div className="docLegendItem" key={it.term}>
              <span className="docLegendDot" style={{ background: it.color, boxShadow: `0 0 8px ${it.color}` }} />
              <span className="docLegendTerm">{it.term}</span>
              <span className="docLegendText">{it.text}</span>
            </div>
          ))}
        </div>
      );
    case 'deps':
      return (
        <div className="docDeps" role="table">
          <div className="docDepsRow docDepsHead" role="row">
            <span role="columnheader">{block.head[0]}</span>
            <span />
            <span role="columnheader">{block.head[1]}</span>
          </div>
          {block.rows.map(([a, b]) => (
            <div className="docDepsRow" role="row" key={a}>
              <span role="cell" className="docDepsIf">{a}</span>
              <LuArrowRight className="docDepsArrow" aria-hidden="true" />
              <span role="cell">{b}</span>
            </div>
          ))}
        </div>
      );
  }
};

export const DocsPage: React.FC<DocsPageProps> = ({ onNavigate }) => {
  const { lang } = useLang();
  const copy = DOCS[lang];
  const [activeId, setActiveId] = useState(copy.sections[0].id);
  const contentRef = useRef<HTMLDivElement>(null);

  const index = Math.max(0, copy.sections.findIndex((s) => s.id === activeId));
  const section = copy.sections[index];
  const prev = copy.sections[index - 1];
  const next = copy.sections[index + 1];
  const Icon = SECTION_ICONS[section.id] ?? LuInfo;

  // Раздел меняется внутри панели — сама страница остаётся на месте.
  const open = (id: string) => {
    setActiveId(id);
    contentRef.current?.scrollTo({ top: 0 });
  };

  return (
    <div className="docsView">
      <header className="docsHeader">
        <div>
          <span className="docsBadge">{copy.badge}</span>
          <h1 className="docsTitle">{copy.title}</h1>
          <p className="docsLead">{copy.lead}</p>
        </div>
        <div className="docsHeaderActions">
          <button type="button" className="docsBtn docsBtn--primary" onClick={() => onNavigate?.('search')}>
            {copy.ctaSearch} <LuArrowRight />
          </button>
          <button type="button" className="docsBtn" onClick={() => onNavigate?.('session')}>
            {copy.ctaSession}
          </button>
        </div>
      </header>

      <div className="docsShell">
        <nav className="docsNav" aria-label={copy.tocLabel}>
          {copy.sections.map((s) => {
            const NavIcon = SECTION_ICONS[s.id] ?? LuInfo;
            return (
              <button
                key={s.id}
                type="button"
                className={`docsNavItem ${s.id === section.id ? 'isActive' : ''}`}
                onClick={() => open(s.id)}
                aria-current={s.id === section.id ? 'page' : undefined}
              >
                <NavIcon className="docsNavIcon" aria-hidden="true" />
                <span>{s.title}</span>
              </button>
            );
          })}
        </nav>

        <div className="docsContent" ref={contentRef}>
          <article className="docsArticle" key={section.id}>
            <div className="docsArticleHead">
              <span className="docsArticleIcon"><Icon aria-hidden="true" /></span>
              <h2>{section.title}</h2>
            </div>
            {section.blocks.map((b, j) => <Block block={b} key={j} />)}
          </article>

          <div className="docsPager">
            {prev ? (
              <button type="button" className="docsPagerBtn" onClick={() => open(prev.id)}>
                <LuChevronLeft /> {prev.title}
              </button>
            ) : <span />}
            {next && (
              <button type="button" className="docsPagerBtn isNext" onClick={() => open(next.id)}>
                {next.title} <LuChevronRight />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DocsPage;

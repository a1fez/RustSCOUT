import { useState } from 'react';
import { LuPlus, LuPencil, LuTrash2, LuCheck, LuX } from 'react-icons/lu';
import type { PlayerData } from '../cardContainer/player';
import { GROUP_COLORS, MAX_GROUPS, groupHas, type GroupsApi, type PlayerGroup } from './groups';
import { useLang } from '../i18n/LanguageContext';
import './groupsBar.css';

interface GroupsBarProps {
  api: GroupsApi;
  cards: PlayerData[];
  active: string | null;                 // id выбранной папки, null — «все карточки»
  onSelect: (id: string | null) => void;
}

export const GroupsBar = ({ api, cards, active, onSelect }: GroupsBarProps) => {
  const { t } = useLang();
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);

  const activeGroup = api.groups.find((g) => g.id === active) ?? null;
  const loadedIn = (g: PlayerGroup) => cards.filter((c) => groupHas(g, c)).length;

  const submitCreate = () => {
    const g = api.createGroup(draft);
    if (g) onSelect(g.id);
    setDraft('');
    setCreating(false);
  };

  const submitRename = () => {
    if (renaming) api.renameGroup(renaming, draft);
    setDraft('');
    setRenaming(null);
  };

  const remove = (g: PlayerGroup) => {
    if (!window.confirm(t('groups.deleteConfirm', { name: g.name }))) return;
    api.deleteGroup(g.id);
    onSelect(null);
  };

  return (
    <div className="groupsBar">
      <div className="groupsChips" role="tablist" aria-label={t('groups.label')}>
        <button
          type="button"
          role="tab"
          aria-selected={active === null}
          className={`groupChip ${active === null ? 'isActive' : ''}`}
          onClick={() => onSelect(null)}
        >
          {t('groups.all')}
          <span className="groupChipCount">{cards.length}</span>
        </button>

        {api.groups.map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={active === g.id}
            className={`groupChip ${active === g.id ? 'isActive' : ''}`}
            style={{ '--folder-color': g.color } as React.CSSProperties}
            onClick={() => onSelect(active === g.id ? null : g.id)}
          >
            <span className="groupDot" />
            {g.name}
            <span className="groupChipCount">{g.members.length}</span>
          </button>
        ))}

        {creating ? (
          <form className="groupInline" onSubmit={(e) => { e.preventDefault(); submitCreate(); }}>
            <input
              autoFocus
              value={draft}
              maxLength={32}
              placeholder={t('groups.namePlaceholder')}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { setCreating(false); setDraft(''); } }}
            />
            <button type="submit" aria-label={t('groups.create')} disabled={!draft.trim()}><LuCheck /></button>
            <button type="button" aria-label={t('groups.cancel')} onClick={() => { setCreating(false); setDraft(''); }}><LuX /></button>
          </form>
        ) : (
          api.groups.length < MAX_GROUPS && (
            <button type="button" className="groupChip groupChipAdd" onClick={() => setCreating(true)}>
              <LuPlus /> {t('groups.newFolder')}
            </button>
          )
        )}

        <span className={`groupSync ${api.sync === 'error' ? 'isError' : ''}`}>
          {t(`groups.sync.${api.sync}`)}
        </span>
      </div>

      {activeGroup && (
        <div className="groupDetails" style={{ '--folder-color': activeGroup.color } as React.CSSProperties}>
          {renaming === activeGroup.id ? (
            <form className="groupInline" onSubmit={(e) => { e.preventDefault(); submitRename(); }}>
              <input
                autoFocus
                value={draft}
                maxLength={32}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { setRenaming(null); setDraft(''); } }}
              />
              <button type="submit" aria-label={t('groups.save')}><LuCheck /></button>
            </form>
          ) : (
            <span className="groupDetailsInfo">
              {activeGroup.members.length === 0
                ? t('groups.emptyFolder')
                : t('groups.loadedOf', { loaded: loadedIn(activeGroup), total: activeGroup.members.length })}
            </span>
          )}

          <div className="groupColors" aria-label={t('groups.color')}>
            {GROUP_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`groupColor ${activeGroup.color === c ? 'isOn' : ''}`}
                style={{ background: c }}
                onClick={() => api.recolorGroup(activeGroup.id, c)}
                aria-label={c}
              />
            ))}
          </div>

          <div className="groupActions">
            <button
              type="button"
              className="groupAction"
              onClick={() => { setRenaming(activeGroup.id); setDraft(activeGroup.name); }}
              aria-label={t('groups.rename')}
              title={t('groups.rename')}
            >
              <LuPencil />
            </button>
            <button
              type="button"
              className="groupAction isDanger"
              onClick={() => remove(activeGroup)}
              aria-label={t('groups.delete')}
              title={t('groups.delete')}
            >
              <LuTrash2 />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default GroupsBar;

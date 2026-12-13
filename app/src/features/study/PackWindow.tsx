import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { WordPacks, WordParts } from '../../content/study';
import { usForms } from '../../engine/studyPacks';
import { Icon } from '../../components/Icon';
import { PackWords, titleCase } from './PackFinder';
import { FormParts } from './Sheets';

/** Everything in a pack (the user, 2026-12-07): each word with its meaning, synonyms and antonyms, then the family's forms; add it to or take it from the picked packs. */
export function PackWindow({
  head,
  packs,
  parts,
  picked,
  onToggle,
  onClose,
}: {
  head: string;
  packs: WordPacks;
  parts: WordParts;
  picked: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null),
    name = packs.packs[head].name;
  useEffect(() => {
    box.current?.showModal();
  }, []);
  return createPortal(
    <dialog
      ref={box}
      className="study-pack-window"
      aria-labelledby="study-pack-window-title"
      onClose={onClose}
      onClick={e => {
        if (e.target === box.current) onClose();
      }}
    >
      <header>
        <h2 id="study-pack-window-title">
          {titleCase(name)}
          <small>{packs.packs[head].cards.length} words</small>
        </h2>
        <button type="button" className="study-pack-icon" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="body">
        <h3>Words</h3>
        <PackWords head={head} packs={packs} />
        <h3>Forms</h3>
        <div className="study-pack-forms">
          <FormParts forms={usForms(parts.words[head], packs.us[head], name)} name={name} />
        </div>
      </div>
      <footer>
        <button type="button" onClick={onToggle}>
          {picked ? 'Untick This Pack' : 'Tick This Pack'}
        </button>
        <button type="button" className="primary" onClick={onClose}>
          Done
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}

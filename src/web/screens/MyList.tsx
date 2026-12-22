import { faFileImport, faPalette, faPen, faPlus, faSort } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { type ChangeEvent, type FormEvent, useRef, useState } from 'react';
import type { Me, OwnItem } from '../api';
import { ImportSheet } from '../components/ImportSheet';
import { ItemSheet } from '../components/ItemSheet';
import { OwnItemSummary } from '../components/OwnItemSummary';
import { ReorderList } from '../components/ReorderList';
import { SortMenu } from '../components/SortMenu';
import { ThemeSwatches } from '../components/ThemeSwatches';
import { Card, cardGrid, ErrorMessage, Loading, PageHeader, Screen } from '../components/ui';
import { wishlistName } from '../format';
import {
  useMyWishlist,
  useReadOnly,
  useRenameWishlist,
  useReorderItems,
  useSetWishlistTheme,
  useSort,
  useWishlistTheme,
} from '../hooks';
import { type PickedFile, readCsvFile } from '../import/csvImport';
import { sortItems } from '../sorting/sorts';

function RenameForm({ current, untitled, onDone }: { current: string | null; untitled: string; onDone: () => void }) {
  const [name, setName] = useState(current ?? '');
  const rename = useRenameWishlist();

  // An empty box clears the title, and the app then names the wishlist after its owner.
  function submit(e: FormEvent) {
    e.preventDefault();
    void rename.trigger(name.trim() || null, { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} className='flex flex-col gap-2 px-5 pt-14 pb-4'>
      <label htmlFor='list-name' className='text-sm text-muted'>
        Wishlist title
      </label>
      <input
        id='list-name'
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder={untitled}
        aria-describedby='list-name-hint'
        maxLength={60}
        autoFocus
        className='h-12 rounded-xl border-[1.5px] border-primary bg-card px-3.5 font-display text-2xl font-extrabold text-ink outline-none'
      />
      <p id='list-name-hint' className='m-0 text-sm text-muted'>Clear the title to use “{untitled}”.</p>
      {rename.error && (
        <p role='alert' className='m-0 text-sm text-danger'>
          {rename.error instanceof Error ? rename.error.message : 'Couldn’t rename it.'}
        </p>
      )}
      <div className='flex gap-2'>
        <button
          type='submit'
          disabled={rename.isMutating}
          className='h-11 rounded-[10px] bg-primary px-4 font-medium text-on-primary'
        >
          Save
        </button>
        <button type='button' onClick={onDone} className='h-11 rounded-[10px] bg-chip px-4 text-soft'>
          Cancel
        </button>
      </div>
    </form>
  );
}

type ThemeFormProps = { preview: string | null; onPreview: (themeId: string | null) => void; onDone: () => void };

/** Picks the wishlist theme gift-givers see. Each pick previews the theme on this screen until Save keeps it. */
function ThemeForm({ preview, onPreview, onDone }: ThemeFormProps) {
  const setTheme = useSetWishlistTheme();

  function submit(e: FormEvent) {
    e.preventDefault();
    void setTheme.trigger(preview, { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} className='mx-5 mb-4 flex flex-col gap-3'>
      <fieldset className='m-0 flex flex-col gap-2 border-0 p-0'>
        <legend className='mb-2 text-sm text-muted'>Wishlist theme</legend>
        <ThemeSwatches name='wishlist-theme' selected={preview} onSelect={onPreview} none />
      </fieldset>
      <p className='m-0 text-sm text-muted'>
        Gift-givers see your wishlist in this theme. None shows them their own.
      </p>
      {setTheme.error && <ErrorMessage error={setTheme.error} />}
      <div className='flex gap-2'>
        <button
          type='submit'
          disabled={setTheme.isMutating}
          className='h-11 rounded-[10px] bg-primary px-4 font-medium text-on-primary disabled:opacity-50'
        >
          Save
        </button>
        <button type='button' onClick={onDone} className='h-11 rounded-[10px] bg-chip px-4 text-soft'>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function MyList({ me }: { me: Me }) {
  const { data, error, isLoading, mutate } = useMyWishlist();
  const readOnly = !!useReadOnly();
  // undefined: sheet closed. null: adding. An item: editing it.
  const [sheetItem, setSheetItem] = useState<OwnItem | null | undefined>(undefined);
  const [renaming, setRenaming] = useState(false);
  const [picked, setPicked] = useState<PickedFile>();
  const filePicker = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useSort();
  const [reordering, setReordering] = useState(false);
  const reorder = useReorderItems();
  const untitled = wishlistName(null, me.displayName);
  const stopRenaming = () => setRenaming(false);
  // Set while the owner picks a wishlist theme: the pick to preview, null for None. Read-only mode drops the preview.
  const [picking, setPicking] = useState<{ themeId: string | null }>();
  useWishlistTheme(picking && !readOnly ? picking.themeId : data?.themeId);

  // Reordering always shows the owner's order, and leaves the view on it.
  function startReorder() {
    setSort('order');
    reorder.reset();
    setReordering(true);
  }

  function saveOrder(itemIds: string[]) {
    void reorder.trigger(itemIds, { onSuccess: () => setReordering(false) });
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Cleared so picking the same file again (say, after fixing it) still fires a change.
    e.target.value = '';
    if (file) setPicked(await readCsvFile(file));
  }

  return (
    <Screen>
      {renaming && data ? <RenameForm current={data.title} untitled={untitled} onDone={stopRenaming} /> : (
        <PageHeader
          eyebrow='My list'
          title={wishlistName(data?.title, me.displayName)}
          subtitle={me.displayName}
          action={data && !readOnly && (
            <>
              <button
                type='button'
                onClick={() => filePicker.current?.click()}
                className='flex h-11 shrink-0 items-center gap-2 rounded-full bg-card px-4 text-soft'
              >
                <FontAwesomeIcon icon={faFileImport} aria-hidden='true' />
                Import
              </button>
              <button
                type='button'
                aria-label='Pick wishlist theme'
                aria-expanded={!!picking}
                onClick={() => setPicking(picking ? undefined : { themeId: data.themeId })}
                className='flex size-11 shrink-0 items-center justify-center rounded-full bg-card text-soft'
              >
                <FontAwesomeIcon icon={faPalette} aria-hidden='true' />
              </button>
              <button
                type='button'
                aria-label='Edit wishlist title'
                onClick={() => setRenaming(true)}
                className='flex size-11 shrink-0 items-center justify-center rounded-full bg-card text-soft'
              >
                <FontAwesomeIcon icon={faPen} aria-hidden='true' />
              </button>
            </>
          )}
        />
      )}

      {picking && !readOnly && (
        <ThemeForm
          preview={picking.themeId}
          onPreview={themeId => setPicking({ themeId })}
          onDone={() => setPicking(undefined)}
        />
      )}

      {isLoading && <Loading />}
      {error && <ErrorMessage error={error} retry={() => void mutate()} />}
      {data && data.items.length === 0 && (
        <p className='px-5 text-muted'>
          Your list is empty. Add the first thing you’d like, or import a list you already keep as a CSV file.
        </p>
      )}

      {data && data.items.length > 0 && !reordering && (
        <div className='flex items-center justify-between gap-2 px-3 pb-2'>
          <SortMenu sort={sort} onChange={setSort} ownerName={undefined} />
          {data.items.length > 1 && !readOnly && (
            <button
              type='button'
              onClick={startReorder}
              className='flex h-11 items-center gap-2 rounded-full bg-card px-4 text-sm text-soft'
            >
              <FontAwesomeIcon icon={faSort} aria-hidden='true' />
              Reorder
            </button>
          )}
        </div>
      )}

      {data && reordering
        ? (
          <ReorderList
            items={data.items}
            saving={reorder.isMutating}
            error={reorder.error}
            onDone={saveOrder}
            onCancel={() => setReordering(false)}
          />
        )
        : (
          <ul className={cardGrid}>
            {data && sortItems(data.items, sort).map(item => (
              <li key={item.id}>
                <Card className='h-full'>
                  <button
                    type='button'
                    onClick={() => setSheetItem(item)}
                    disabled={readOnly}
                    className='flex w-full items-center gap-2.5 px-4 py-3.5 text-left text-ink md:h-full md:flex-wrap md:content-start md:items-start'
                  >
                    <OwnItemSummary item={item} cardTop />
                  </button>
                </Card>
              </li>
            ))}
          </ul>
        )}

      {data && data.items.length > 0 && !reordering && !readOnly && (
        <p className='mx-5 mt-3 text-[13px] leading-snug text-muted'>
          You won’t see what’s been bought. Tap an item to edit or remove it.
        </p>
      )}

      {!reordering && !readOnly && (
        <button
          type='button'
          onClick={() => setSheetItem(null)}
          className='fixed right-[max(20px,calc(50vw-204px))] bottom-24 md:right-[max(20px,calc(50vw-555px))] md:bottom-8 flex h-14 items-center gap-2 rounded-xl bg-primary px-5.5 text-base font-medium text-on-primary shadow-[0_6px_16px_rgba(0,0,0,0.25)]'
        >
          <FontAwesomeIcon icon={faPlus} aria-hidden='true' />
          Add item
        </button>
      )}

      <ItemSheet item={sheetItem} onClose={() => setSheetItem(undefined)} />

      <input
        ref={filePicker}
        type='file'
        // The MIME types help Android pickers that grey out files the extension alone doesn't match.
        accept='.csv,text/csv,text/comma-separated-values'
        onChange={e => void pickFile(e)}
        hidden
      />
      <ImportSheet file={picked} existing={data?.items ?? []} onClose={() => setPicked(undefined)} />
    </Screen>
  );
}

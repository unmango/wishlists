import { faBan, faCheck } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { themes } from '../appearance/appearance';

type Props = {
  name: string;
  /** The picked theme's id, or null for None. */
  selected: string | null;
  onSelect: (themeId: string | null) => void;
  /** Offers a "None" choice ahead of the themes. */
  none?: boolean;
};

const swatch =
  'flex size-11 items-center justify-center rounded-full ring-offset-2 ring-offset-card peer-checked:ring-2 peer-checked:ring-primary peer-focus-visible:outline-2 peer-focus-visible:outline-primary';

/** A radio group of the theme catalog's swatches, each split into its main and "really want" colors. */
export function ThemeSwatches({ name, selected, onSelect, none }: Props) {
  const choices = [...(none ? [null] : []), ...themes];
  return (
    <div className='flex flex-wrap gap-3'>
      {choices.map(x => {
        const id = x?.id ?? null;
        return (
          <label key={id ?? 'none'} className='flex cursor-pointer flex-col items-center gap-1 text-[13px] text-soft'>
            <input
              type='radio'
              name={name}
              className='peer sr-only'
              checked={selected === id}
              onChange={() =>
                onSelect(id)}
            />
            {x
              ? (
                <span
                  aria-hidden='true'
                  className={`${swatch} text-white`}
                  style={{
                    background: `linear-gradient(135deg, ${x.light.colors.primary} 50%, ${x.light.colors.accent} 50%)`,
                  }}
                >
                  {selected === id && <FontAwesomeIcon icon={faCheck} />}
                </span>
              )
              : (
                <span aria-hidden='true' className={`${swatch} border-[1.5px] border-dashed border-field text-faint`}>
                  <FontAwesomeIcon icon={selected === null ? faCheck : faBan} />
                </span>
              )}
            {x?.name ?? 'None'}
          </label>
        );
      })}
    </div>
  );
}

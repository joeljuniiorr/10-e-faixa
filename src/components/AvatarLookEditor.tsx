import {
  bodyLabels,
  bootColors,
  hairColors,
  hairStyles,
  kitLabels,
  skinTones,
  type AvatarLook,
  type BodyType,
  type KitColor,
} from '../utils/avatarLook'

type AvatarLookEditorProps = {
  look: AvatarLook
  saving: boolean
  onChange: (look: AvatarLook) => void
  onSave: () => void
  onCancel: () => void
}

type SwatchGroupProps = {
  legend: string
  name: string
  colors: readonly string[]
  value: string
  labels?: string[]
  onPick: (color: string) => void
}

function SwatchGroup({ legend, name, colors, value, labels, onPick }: SwatchGroupProps) {
  return (
    <fieldset className="look-editor__group">
      <legend>{legend}</legend>
      <div className="look-editor__swatches">
        {colors.map((color, index) => (
          <label key={color} className="look-swatch" title={labels?.[index]}>
            <input
              type="radio"
              name={name}
              value={color}
              checked={value === color}
              onChange={() => onPick(color)}
            />
            <span style={{ background: color }} aria-hidden="true" />
            <span className="visually-hidden">
              {labels?.[index] ?? `${legend} ${index + 1}`}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const skinLabels = ['Pele bem clara', 'Pele clara', 'Pele morena clara', 'Pele morena', 'Pele negra', 'Pele negra escura']
const hairColorLabels = ['Preto', 'Castanho escuro', 'Castanho claro', 'Loiro', 'Grisalho', 'Ruivo']
const bootLabels = ['Lima', 'Branca', 'Preta', 'Laranja', 'Azul', 'Rosa']

/** Personalizar o boneco: muda na hora no 3D e só grava ao salvar. */
export function AvatarLookEditor({ look, saving, onChange, onSave, onCancel }: AvatarLookEditorProps) {
  const update = (patch: Partial<AvatarLook>) => onChange({ ...look, ...patch })

  return (
    <form
      className="look-editor"
      aria-label="Personalizar boneco"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <fieldset className="look-editor__group">
        <legend>Corpo</legend>
        <div className="look-editor__chips">
          {(Object.keys(bodyLabels) as BodyType[]).map((body) => (
            <label key={body} className="look-chip">
              <input
                type="radio"
                name="look-body"
                value={body}
                checked={look.body === body}
                onChange={() => update({ body })}
              />
              <span>{bodyLabels[body]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <SwatchGroup
        legend="Pele"
        name="look-skin"
        colors={skinTones}
        labels={skinLabels}
        value={look.skin}
        onPick={(skin) => update({ skin })}
      />

      <fieldset className="look-editor__group">
        <legend>Cabelo</legend>
        <div className="look-editor__chips">
          {hairStyles.map((style) => (
            <label key={style.value} className="look-chip">
              <input
                type="radio"
                name="look-hair"
                value={style.value}
                checked={look.hairStyle === style.value}
                onChange={() => update({ hairStyle: style.value })}
              />
              <span>{style.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {look.hairStyle !== 'careca' && (
        <SwatchGroup
          legend="Cor do cabelo"
          name="look-hair-color"
          colors={hairColors}
          labels={hairColorLabels}
          value={look.hairColor}
          onPick={(hairColor) => update({ hairColor })}
        />
      )}

      <div className="look-editor__row">
        <fieldset className="look-editor__group">
          <legend>Uniforme</legend>
          <div className="look-editor__chips">
            {(Object.keys(kitLabels) as KitColor[]).map((kit) => (
              <label key={kit} className={`look-chip look-chip--${kit}`}>
                <input
                  type="radio"
                  name="look-kit"
                  value={kit}
                  checked={look.kit === kit}
                  onChange={() => update({ kit })}
                />
                <span>{kitLabels[kit]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="look-editor__number">
          <span>Número</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={99}
            value={look.number}
            onChange={(event) => {
              const value = Math.round(Number(event.target.value))

              if (Number.isFinite(value) && value >= 0 && value <= 99) {
                update({ number: value })
              }
            }}
          />
        </label>
      </div>

      <label className="look-editor__toggle">
        <input
          type="checkbox"
          checked={look.beard}
          onChange={(event) => update({ beard: event.target.checked })}
        />
        <span>Barba</span>
      </label>

      <SwatchGroup
        legend="Chuteira"
        name="look-boots"
        colors={bootColors}
        labels={bootLabels}
        value={look.boots}
        onPick={(boots) => update({ boots })}
      />

      <div className="look-editor__actions">
        <button type="submit" className="look-editor__save" disabled={saving}>
          {saving ? 'Salvando...' : 'Salvar visual'}
        </button>
        <button type="button" className="look-editor__cancel" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

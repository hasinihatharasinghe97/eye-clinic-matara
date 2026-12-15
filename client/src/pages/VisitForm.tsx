import { useEffect, useState } from 'react';
import { clearLeaveGuard, useLeaveGuard } from '@/hooks/useLeaveGuard';
import {
  api,
  localClinicDate,
  type CataractData,
  type ExamExternal,
  type InspectionData,
  type SlitLampData,
  type Visit,
  type VisionData,
  type VisualFieldData,
} from '@/lib/api';
import { emptyVisualField, VisualFieldMarker } from '@/components/VisualFieldMarker';
import { useToast } from '@/components/Toast';
import { DateInput } from '@/components/DateInput';
import { plusMinusLabel } from '@/lib/visitSummary';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/components/ui';

type Props = {
  patientId: string;
  visitId?: string;
  patientName?: string | null;
  onDone: () => void;
  onCancel: () => void;
};

/** Worst to best. "-" means the eye is blind. */
const DISTANCE_OPTIONS = [
  '-',
  'PL',
  'HM',
  'CFS',
  '3/60',
  '6/60',
  '6/36',
  '6/24',
  '6/18',
  '6/12',
  '6/9',
  '6/6',
];

/** "-" = blind, then 1 (best) to 12 (worst). */
const NEAR_OPTIONS = ['-', ...Array.from({ length: 12 }, (_, i) => String(i + 1))];
const EYE_KEYS = ['rEye', 'rPh', 'lEye', 'lPh'] as const;

/** Distance and near vision have no blank choice: an unset eye shows and saves as "-". */
function withVisionDefaults(vision: VisionData): VisionData {
  const fill = (row: VisionData['distance'] = {}) =>
    Object.fromEntries(EYE_KEYS.map((k) => [k, row[k] || '-']));
  return { ...vision, distance: fill(vision.distance), near: fill(vision.near) };
}
const COLOR_VISION_OPTIONS = Array.from({ length: 30 }, (_, i) => String(i + 1));
const CONTRAST_OPTIONS = Array.from({ length: 10 }, (_, i) => String(i + 1));
/** Glare / halo test result: + (positive) or - (negative). */
const PLUS_MINUS_OPTIONS = ['+', '-'];

function parseVisualField(raw: Visit['visualField']): VisualFieldData {
  if (!raw) return emptyVisualField();
  if (typeof raw === 'object') {
    return {
      r: { tl: false, tr: false, bl: false, br: false, ...raw.r },
      l: { tl: false, tr: false, bl: false, br: false, ...raw.l },
      notes: raw.notes || '',
    };
  }
  try {
    const parsed = JSON.parse(raw) as VisualFieldData;
    if (parsed && typeof parsed === 'object' && (parsed.r || parsed.l)) {
      return {
        r: { tl: false, tr: false, bl: false, br: false, ...parsed.r },
        l: { tl: false, tr: false, bl: false, br: false, ...parsed.l },
        notes: parsed.notes || '',
      };
    }
  } catch {
    /* legacy free-text */
  }
  return { ...emptyVisualField(), notes: String(raw) };
}

function parseIop(raw: Visit['iop']): { r: string; l: string } {
  if (!raw) return { r: '', l: '' };
  if (typeof raw === 'object') {
    return { r: String(raw.r ?? ''), l: String(raw.l ?? '') };
  }
  try {
    const parsed = JSON.parse(raw) as { r?: string; l?: string };
    if (parsed && typeof parsed === 'object' && ('r' in parsed || 'l' in parsed)) {
      return { r: String(parsed.r ?? ''), l: String(parsed.l ?? '') };
    }
  } catch {
    /* legacy single IOP string */
  }
  return { r: String(raw), l: '' };
}

function parseColorVision(raw: Visit['colorVision']): { r: string; l: string } {
  if (!raw) return { r: '', l: '' };
  if (typeof raw === 'object') {
    return { r: String(raw.r ?? ''), l: String(raw.l ?? '') };
  }
  try {
    const parsed = JSON.parse(raw) as { r?: string; l?: string };
    if (parsed && typeof parsed === 'object' && ('r' in parsed || 'l' in parsed)) {
      return { r: String(parsed.r ?? ''), l: String(parsed.l ?? '') };
    }
  } catch {
    /* legacy single score */
  }
  return { r: String(raw), l: '' };
}

type FormState = {
  visitDate: string;
  coComplaints: string;
  ocOther: string;
  familyHistory: string;
  examExternal: ExamExternal;
  vision: VisionData;
  inspection: InspectionData;
  slitLamp: SlitLampData;
  cataract: CataractData;
  ixHistory: string;
  diagnosis: string;
  iop: { r: string; l: string };
  colorVision: { r: string; l: string };
  visualField: VisualFieldData;
  notes: string;
};

const blank = (): FormState => ({
  visitDate: localClinicDate(),
  coComplaints: '',
  ocOther: '',
  familyHistory: '',
  examExternal: {},
  vision: withVisionDefaults({
    distance: {},
    near: {},
    contrast: {},
    glare: {},
    halo: {},
    amsler: {},
  }),
  inspection: {},
  slitLamp: {},
  cataract: {},
  ixHistory: '',
  diagnosis: '',
  iop: { r: '', l: '' },
  colorVision: { r: '', l: '' },
  visualField: emptyVisualField(),
  notes: '',
});

function SelectField({
  label,
  value,
  options,
  onChange,
  allowEmpty,
  emptyLabel = '-',
  optionLabel,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  allowEmpty?: boolean;
  /** Text for the blank choice (needed where "-" is itself a value). */
  emptyLabel?: string;
  optionLabel?: (opt: string) => string;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {allowEmpty !== false && <option value="">{emptyLabel}</option>}
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {optionLabel ? optionLabel(opt) : opt}
          </option>
        ))}
      </select>
    </div>
  );
}

export function VisitForm({ patientId, visitId, patientName, onDone, onCancel }: Props) {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(blank);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  useLeaveGuard(dirty);

  useEffect(() => {
    if (!visitId) return;
    api
      .getVisit(patientId, visitId)
      .then((v: Visit) => {
        setForm({
          visitDate: v.visitDate,
          coComplaints: v.coComplaints || '',
          ocOther: v.ocOther || '',
          familyHistory: v.familyHistory || '',
          examExternal: v.examExternal || {},
          vision: withVisionDefaults({
            ...v.vision,
            distance: v.vision?.distance || {},
            near: v.vision?.near || {},
            contrast: v.vision?.contrast || {},
            glare: v.vision?.glare || {},
            amsler: v.vision?.amsler || {},
            halo: v.vision?.halo || {},
          }),
          inspection: v.inspection || {},
          slitLamp: v.slitLamp || {},
          cataract: v.cataract || {},
          ixHistory: v.ixHistory || '',
          diagnosis: v.diagnosis || '',
          iop: parseIop(v.iop),
          colorVision: parseColorVision(v.colorVision),
          visualField: parseVisualField(v.visualField),
          notes: v.notes || '',
        });
      })
      .catch((err) => toast.error(errorMessage(err, 'Failed to load visit')));
  }, [patientId, visitId, toast]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        ...form,
        iop: JSON.stringify(form.iop),
        colorVision: JSON.stringify(form.colorVision),
        visualField: JSON.stringify(form.visualField),
      };
      if (visitId) await api.updateVisit(patientId, visitId, payload);
      else await api.createVisit(patientId, payload);
      clearLeaveGuard();
      onDone();
    } catch (err) {
      toast.error(errorMessage(err, 'Save failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="card"
      onSubmit={submit}
      onChange={() => setDirty(true)}
      onClick={(e) => {
        // Picture-style inputs (visual field, grids) change data on click, not on change.
        if ((e.target as Element).closest('svg, [data-marks-dirty]')) setDirty(true);
      }}
    >
      <h2>{visitId ? 'Edit visit' : 'New eye screening visit'}</h2>
      {patientName && (
        <p className="muted" style={{ marginTop: '-0.35rem' }}>
          Patient: <strong>{patientName}</strong>
        </p>
      )}

      <div className="grid-2">
        <div className="field">
          <label>Visit date</label>
          <DateInput
            value={form.visitDate}
            onChange={(e) => setForm((f) => ({ ...f, visitDate: e.target.value }))}
            required
          />
        </div>
        <div className="field">
          <label>Diagnosis</label>
          <input
            value={form.diagnosis}
            onChange={(e) => setForm((f) => ({ ...f, diagnosis: e.target.value }))}
            placeholder="e.g. Cataract OU"
          />
        </div>
        <div className="field wide">
          <label>C/O (Complaints)</label>
          <textarea
            value={form.coComplaints}
            onChange={(e) => setForm((f) => ({ ...f, coComplaints: e.target.value }))}
            placeholder="e.g. Blurred vision for 3 months"
          />
        </div>
        <div className="field wide">
          <label>O.C (Other complaints / observations)</label>
          <textarea
            value={form.ocOther}
            onChange={(e) => setForm((f) => ({ ...f, ocOther: e.target.value }))}
            placeholder="e.g. Mild photophobia"
          />
        </div>
        <div className="field wide">
          <label>Family history</label>
          <input
            value={form.familyHistory}
            onChange={(e) => setForm((f) => ({ ...f, familyHistory: e.target.value }))}
            placeholder="e.g. Mother - cataract"
          />
        </div>
      </div>

      <h3 className="section-title">External examination</h3>
      <div className="grid-2">
        {(
          [
            ['headPosture', 'Head posture'],
            ['foreheadFacialSymmetry', 'Forehead and facial symmetry'],
            ['eyebrows', 'Eyebrows'],
            ['eyelids', 'Eyelids'],
            ['palpebralAperture', 'Palpebral aperture'],
            ['lacrimalApparatus', 'Lacrimal apparatus'],
            ['eyeball', 'Eyeball'],
          ] as const
        ).map(([key, label]) => (
          <div className="field" key={key}>
            <label>{label}</label>
            <input
              value={form.examExternal[key] || ''}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  examExternal: { ...f.examExternal, [key]: e.target.value },
                }))
              }
            />
          </div>
        ))}
      </div>

      <h3 className="section-title">Distance vision</h3>
      <div className="grid-4">
        {(
          [
            ['rEye', 'R-Eye'],
            ['rPh', 'R ph'],
            ['lEye', 'L-Eye'],
            ['lPh', 'L ph'],
          ] as const
        ).map(([key, label]) => (
          <SelectField
            key={key}
            label={label}
            value={form.vision.distance?.[key] || ''}
            options={DISTANCE_OPTIONS}
            allowEmpty={false}
            optionLabel={(opt) => (opt === '-' ? '- (blind)' : opt)}
            onChange={(v) =>
              setForm((f) => ({
                ...f,
                vision: {
                  ...f.vision,
                  distance: { ...f.vision.distance, [key]: v },
                },
              }))
            }
          />
        ))}
      </div>

      <h3 className="section-title">Near vision</h3>
      <div className="grid-4">
        {(
          [
            ['rEye', 'R-Eye'],
            ['rPh', 'R ph'],
            ['lEye', 'L-Eye'],
            ['lPh', 'L ph'],
          ] as const
        ).map(([key, label]) => (
          <SelectField
            key={key}
            label={label}
            value={form.vision.near?.[key] || ''}
            options={NEAR_OPTIONS}
            allowEmpty={false}
            optionLabel={(opt) => (opt === '-' ? '- (blind)' : opt)}
            onChange={(v) =>
              setForm((f) => ({
                ...f,
                vision: {
                  ...f.vision,
                  near: { ...f.vision.near, [key]: v },
                },
              }))
            }
          />
        ))}
      </div>

      <h3 className="section-title">Visual field</h3>
      <VisualFieldMarker
        value={form.visualField}
        onChange={(visualField) => setForm((f) => ({ ...f, visualField }))}
      />

      <h3 className="section-title">Color vision</h3>
      <div className="grid-2">
        <SelectField
          label="R-Eye (1-30)"
          value={form.colorVision.r}
          options={COLOR_VISION_OPTIONS}
          onChange={(r) => setForm((f) => ({ ...f, colorVision: { ...f.colorVision, r } }))}
        />
        <SelectField
          label="L-Eye (1-30)"
          value={form.colorVision.l}
          options={COLOR_VISION_OPTIONS}
          onChange={(l) => setForm((f) => ({ ...f, colorVision: { ...f.colorVision, l } }))}
        />
      </div>

      <h3 className="section-title">Contrast sensitivity</h3>
      <div className="grid-2">
        {(
          [
            ['rEye', 'R-Eye (1-10)'],
            ['lEye', 'L-Eye (1-10)'],
          ] as const
        ).map(([key, label]) => (
          <SelectField
            key={key}
            label={label}
            value={form.vision.contrast?.[key] || ''}
            options={CONTRAST_OPTIONS}
            onChange={(v) =>
              setForm((f) => ({
                ...f,
                vision: {
                  ...f.vision,
                  contrast: { ...f.vision.contrast, [key]: v },
                },
              }))
            }
          />
        ))}
      </div>

      <h3 className="section-title">Glare and halo tests</h3>
      <div className="grid-4">
        {(
          [
            ['glare', 'rEye', 'Glare test - R-Eye'],
            ['glare', 'lEye', 'Glare test - L-Eye'],
            ['halo', 'rEye', 'Halo test - R-Eye'],
            ['halo', 'lEye', 'Halo test - L-Eye'],
          ] as const
        ).map(([test, eye, label]) => (
          <SelectField
            key={`${test}-${eye}`}
            label={label}
            value={form.vision[test]?.[eye] || ''}
            options={PLUS_MINUS_OPTIONS}
            emptyLabel="Not tested"
            optionLabel={plusMinusLabel}
            onChange={(v) =>
              setForm((f) => ({
                ...f,
                vision: {
                  ...f.vision,
                  [test]: { ...f.vision[test], [eye]: v },
                },
              }))
            }
          />
        ))}
      </div>

      <h3 className="section-title">Amsler grid</h3>
      <div className="grid-2">
        {(
          [
            ['rEye', 'Amsler grid - R-Eye'],
            ['lEye', 'Amsler grid - L-Eye'],
          ] as const
        ).map(([eye, label]) => (
          <SelectField
            key={`amsler-${eye}`}
            label={label}
            value={form.vision.amsler?.[eye] || ''}
            options={PLUS_MINUS_OPTIONS}
            emptyLabel="Not tested"
            optionLabel={plusMinusLabel}
            onChange={(v) =>
              setForm((f) => ({
                ...f,
                vision: {
                  ...f.vision,
                  amsler: { ...f.vision.amsler, [eye]: v },
                },
              }))
            }
          />
        ))}
      </div>

      <h3 className="section-title">Inspection</h3>
      <div className="grid-2">
        {(
          [
            ['sclera', 'Sclera (White / Erythemia)'],
            ['pupilSize', 'Pupil size'],
            ['pupilShape', 'Pupil shape'],
            ['pupillaryLightReflex', 'Pupillary light reflex'],
            ['eyelidPtosis', 'Eyelid ptosis (Yes/No)'],
            ['nystagmus', 'Nystagmus (Yes/No)'],
            ['conjunctiva', 'Conjunctiva (Red / Anemic)'],
            ['ocularMovements', 'Ocular movements (CN III, IV, VI)'],
            ['cornealSensation', 'Corneal sensation'],
          ] as const
        ).map(([key, label]) => (
          <div className="field" key={key}>
            <label>{label}</label>
            <input
              value={form.inspection[key] || ''}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  inspection: { ...f.inspection, [key]: e.target.value },
                }))
              }
            />
          </div>
        ))}
      </div>

      <h3 className="section-title">Slit lamp / IOP</h3>
      <div className="grid-2">
        <div className="field">
          <label>Anterior segment</label>
          <input
            value={form.slitLamp.anteriorSegment || ''}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                slitLamp: { ...f.slitLamp, anteriorSegment: e.target.value },
              }))
            }
          />
        </div>
        <div className="field">
          <label>IOP - Right eye (mmHg)</label>
          <input
            type="number"
            step="any"
            min="0"
            placeholder="e.g. 14"
            value={form.iop.r}
            onChange={(e) => setForm((f) => ({ ...f, iop: { ...f.iop, r: e.target.value } }))}
          />
        </div>
        <div className="field">
          <label>IOP - Left eye (mmHg)</label>
          <input
            type="number"
            step="any"
            min="0"
            placeholder="e.g. 16"
            value={form.iop.l}
            onChange={(e) => setForm((f) => ({ ...f, iop: { ...f.iop, l: e.target.value } }))}
          />
        </div>
        <div className="field">
          <label>Optic nerve head (disc / cup)</label>
          <input
            value={form.slitLamp.opticNerveHead || ''}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                slitLamp: { ...f.slitLamp, opticNerveHead: e.target.value },
              }))
            }
          />
        </div>
        <div className="field">
          <label>Ophthalmoscopy - lens</label>
          <input
            value={form.slitLamp.ophthalmoscopyLens || ''}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                slitLamp: { ...f.slitLamp, ophthalmoscopyLens: e.target.value },
              }))
            }
          />
        </div>
      </div>

      <h3 className="section-title">Cataract assessment</h3>
      <div className="check-row">
        <label>
          <input
            type="checkbox"
            checked={Boolean(form.cataract.rightEye)}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, rightEye: e.target.checked } }))
            }
          />
          R eye
        </label>
        <label>
          <input
            type="checkbox"
            checked={Boolean(form.cataract.leftEye)}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, leftEye: e.target.checked } }))
            }
          />
          L eye
        </label>
        <label>
          <input
            type="checkbox"
            checked={Boolean(form.cataract.psc)}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, psc: e.target.checked } }))
            }
          />
          PSC
        </label>
        <label>
          <input
            type="checkbox"
            checked={Boolean(form.cataract.psx)}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, psx: e.target.checked } }))
            }
          />
          PSX
        </label>
        <label>
          <input
            type="checkbox"
            checked={Boolean(form.cataract.subluxed)}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, subluxed: e.target.checked } }))
            }
          />
          Sub luxed / disloc
        </label>
      </div>
      <div className="grid-3">
        <div className="field">
          <label>NS grade</label>
          <select
            value={form.cataract.nsGrade || ''}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, nsGrade: e.target.value } }))
            }
          >
            <option value="">-</option>
            <option value="NS I">NS I</option>
            <option value="NS II">NS II</option>
            <option value="NS III">NS III</option>
            <option value="NS IV">NS IV</option>
          </select>
        </div>
        <div className="field">
          <label>CVS</label>
          <input
            value={form.cataract.k1 || ''}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, k1: e.target.value } }))
            }
          />
        </div>
        <div className="field">
          <label>Respiratory</label>
          <input
            value={form.cataract.k2 || ''}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, k2: e.target.value } }))
            }
          />
        </div>
        <div className="field">
          <label>GI</label>
          <input
            value={form.cataract.cyl || ''}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, cyl: e.target.value } }))
            }
          />
        </div>
        <div className="field">
          <label>Skin</label>
          <input
            value={form.cataract.cylAxis || ''}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, cylAxis: e.target.value } }))
            }
          />
        </div>
        <div className="field">
          <label>Dominant Dosha</label>
          <input
            value={form.cataract.axialMm || ''}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, axialMm: e.target.value } }))
            }
          />
        </div>
        <div className="field">
          <label>Body Constitution</label>
          <input
            value={form.cataract.diopter || ''}
            onChange={(e) =>
              setForm((f) => ({ ...f, cataract: { ...f.cataract, diopter: e.target.value } }))
            }
          />
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: '0.75rem' }}>
        <div className="field wide">
          <label>Ix / Investigations</label>
          <textarea
            value={form.ixHistory}
            onChange={(e) => setForm((f) => ({ ...f, ixHistory: e.target.value }))}
          />
        </div>
        <div className="field wide">
          <label>Additional notes</label>
          <textarea
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          />
        </div>
      </div>

      <div className="form-actions">
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving...' : 'Save visit'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {'\u2190'} Back without saving
        </Button>
      </div>
    </form>
  );
}

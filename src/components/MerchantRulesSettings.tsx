import React, { useEffect, useMemo, useState } from 'react';
import { Tags } from 'lucide-react';
import type { CategoryRecord } from '../../shared/types';
import { api } from '../lib/api';

interface Props {
  categories: CategoryRecord[];
  onRefresh: () => void;
}

export function MerchantRulesSettings({ categories, onRefresh }: Props) {
  const [selected, setSelected] = useState('');
  const category = categories.find(c => c.id === selected) ?? categories[0];
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savedKeywords = JSON.stringify(category?.merchantKeywords ?? []);
  useEffect(() => {
    setDraft((JSON.parse(savedKeywords) as string[]).join('\n'));
  }, [category?.id, savedKeywords]);

  const keywords = useMemo(() => [...new Set(draft.split(/[\n,]+/)
    .map(k => k.trim().toLowerCase()).filter(Boolean))], [draft]);
  const dirty = JSON.stringify(keywords) !== savedKeywords;

  async function save() {
    if (!category || saving) return;
    setError('');
    setMessage('');
    if (keywords.length > 40 || keywords.some(k => k.length > 60)) {
      setError('Use up to 40 keywords, each at most 60 characters.');
      return;
    }
    const conflict = categories.find(c => c.id !== category.id && c.kind === category.kind &&
      c.merchantKeywords.some(k => keywords.includes(k.trim().toLowerCase())));
    if (conflict) {
      setError(`A keyword is already used by ${conflict.name}. Remove it there first.`);
      return;
    }
    setSaving(true);
    try {
      await api.updateCategoryKeywords(category.id, keywords);
      setDraft(keywords.join('\n'));
      setMessage('Rules saved. New transactions and imports will use them.');
      onRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save rules.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="fw-card mb-4 space-y-4 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <Tags className="h-5 w-5 text-[var(--fw-primary)]" />
        <h2 className="text-lg font-semibold">Merchant rules</h2>
      </div>
      <p className="text-sm opacity-80">Choose a category and add merchant names or keywords, one per line. The longest matching keyword wins. Changes apply to new entries and imports.</p>
      {category ? <>
        <label className="block text-sm font-medium">
          Category
          <select className="fw-input mt-2 w-full px-3 py-2" value={category.id} disabled={saving}
            onChange={e => { setSelected(e.target.value); setMessage(''); setError(''); }}>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name} · {c.kind === 'INCOME' ? 'Income' : 'Expense'}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Keywords
          <textarea className="fw-input mt-2 min-h-32 w-full px-3 py-2" value={draft} disabled={saving}
            placeholder="e.g. swiggy" onChange={e => { setDraft(e.target.value); setMessage(''); setError(''); }} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="fw-btn-primary min-h-11 px-4" disabled={!dirty || saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save rules'}
          </button>
          <button type="button" className="fw-btn-secondary min-h-11 px-4" disabled={!dirty || saving}
            onClick={() => { setDraft((category.merchantKeywords ?? []).join('\n')); setError(''); setMessage(''); }}>
            Discard changes
          </button>
        </div>
      </> : <p className="text-sm">Add a category first to create merchant rules.</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {message && <p role="status" className="text-sm text-green-600">{message}</p>}
    </section>
  );
}

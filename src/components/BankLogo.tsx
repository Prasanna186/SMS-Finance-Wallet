import { Landmark } from 'lucide-react';
import banks from '../lib/bankLogos.json';

export { banks as bankLogos };

const aliases: Record<string, string> = {
  sbi: 'sbin', hdfc: 'hdfc', icici: 'icic', axis: 'utib', kotak: 'kkbk',
  idfc: 'idfb', bob: 'barb', pnb: 'punb', yes: 'yesb',
  hsbc: 'hsbc', americanexpress: 'amex', amex: 'amex',
  statebank: 'sbin', bankofbaroda: 'barb', standardchartered: 'scbl',
};
const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/limited$|ltd$/, '');

export function bankLogoForName(name?: string) {
  const value = normalize(name ?? '');
  if (!value) return undefined;
  const exact = banks.find(bank => value === normalize(bank.name) || value === bank.slug);
  if (exact) return exact;
  const named = banks.filter(bank => value.startsWith(normalize(bank.name)))
    .sort((a, b) => normalize(b.name).length - normalize(a.name).length)[0];
  if (named) return named;
  const alias = Object.entries(aliases).find(([key]) => value === key ||
    value.startsWith(key + 'bank') || value.startsWith(key + 'card') || value.startsWith(key + 'india'));
  return alias ? banks.find(bank => bank.slug === alias[1]) :
    banks.find(bank => value === normalize(bank.name).replace(/bank$/, ''));
}

export function bankLogoFromVariant(variant?: string, name?: string) {
  const slug = variant?.startsWith('bank-logo:') ? variant.slice(10) : undefined;
  return banks.find(bank => bank.slug === slug) ?? bankLogoForName(name);
}

export function BankLogo({ slug, size = 32 }: { slug?: string; size?: number }) {
  const bank = banks.find(item => item.slug === slug);
  return <span aria-hidden="true" className="inline-grid shrink-0 place-items-center overflow-hidden rounded-lg bg-white text-slate-500"
    style={{ width: size, height: size }}>
    {bank ? <img src={`/bank-logos/${bank.slug}.svg`} alt="" className="h-[70%] w-[70%] object-contain" /> : <Landmark size={size * 0.55}/>}
  </span>;
}

import { Bot } from 'lucide-react';
import Link from 'next/link';

const look =
  'adviser-button fixed z-[45] flex items-center justify-center w-14 h-14 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white border-2 border-white shadow-lg shadow-indigo-900/25 cursor-pointer active:scale-95 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5]';

/** Ekran burchagida doim turadigan robot tugmasi. Boshqa sahifalarda (onClick yo'q) bosh sahifadagi maslahatchini ochadi */
export default function AdviserButton({ onClick }: { onClick?: () => void }) {
  const icon = <Bot className="w-7 h-7" />;
  return onClick ? (
    <button type="button" onClick={onClick} title="Maslahatchi" aria-label="Maslahatchini ochish" className={look}>{icon}</button>
  ) : (
    <Link href="/?maslahat=1" title="Maslahatchi" aria-label="Maslahatchini ochish" className={look}>{icon}</Link>
  );
}

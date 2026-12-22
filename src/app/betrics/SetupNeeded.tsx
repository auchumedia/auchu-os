// Affiché tant que la migration 057 n'a pas été exécutée dans Supabase.
export default function SetupNeeded() {
  return (
    <div className="font-manrope bg-white rounded-[32px] p-8 max-w-2xl">
      <p className="text-[13px] font-bold text-[#0F7A43] uppercase tracking-wider">Betrics</p>
      <h1 className="text-[28px] font-extrabold text-[#0B0B0F] mt-1">Une dernière étape</h1>
      <p className="text-[14.5px] text-gray-600 mt-3 leading-relaxed">
        L’espace Betrics a besoin de ses tables dans Supabase. Ouvre <b>Supabase → SQL Editor</b>,
        colle le contenu du fichier <code className="bg-[#F0F1F3] rounded px-1.5 py-0.5 text-[13px]">supabase/migrations/057_workspaces_betrics.sql</code> et
        clique sur <b>Run</b>. Recharge ensuite cette page.
      </p>
    </div>
  )
}

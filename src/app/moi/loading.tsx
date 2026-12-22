// Squelette bento léger — même style que src/app/dashboard/loading.tsx,
// affiché immédiatement pendant que la zone /moi charge ses données.
export default function MoiLoading() {
  return (
    <div className="font-manrope flex flex-col gap-6 animate-pulse">
      <div className="flex flex-col gap-2">
        <div className="h-9 w-72 max-w-full rounded-full bg-[#E1E4E9]" />
        <div className="h-4 w-48 rounded-full bg-[#E1E4E9]" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="bg-white rounded-[32px] h-[220px]" />
        ))}
      </div>
    </div>
  )
}

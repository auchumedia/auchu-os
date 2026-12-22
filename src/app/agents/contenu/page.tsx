'use client'

import { useState } from 'react'
import { Sparkles, Copy, RefreshCw, Check, Loader2 } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import BentoCard from '@/components/ui/BentoCard'
import PillTabs from '@/components/ui/PillTabs'
import { PrimaryButton, SecondaryButton } from '@/components/ui/Button'

const MODES = [
  { id: 'social', label: 'Post social', icon: '📱' },
  { id: 'ads', label: 'Copy pub', icon: '🎯' },
  { id: 'caption', label: 'Caption photo', icon: '📸' },
  { id: 'script', label: 'Script vidéo', icon: '🎬' },
  { id: 'email', label: 'Infolettre', icon: '📧' },
]

const TONES = ['Pro', 'Décontracté', 'Humoristique', 'Inspirant', 'Urgence']
const PLATFORMS = ['Instagram', 'Facebook', 'TikTok', 'LinkedIn', 'Google Ads', 'Meta Ads']

interface Variant {
  label: string
  body: string
}

export default function AgentContenuPage() {
  const [mode, setMode] = useState('social')
  const [clientName, setClientName] = useState('')
  const [brief, setBrief] = useState('')
  const [tone, setTone] = useState('Pro')
  const [platform, setPlatform] = useState('Instagram')
  const [language, setLanguage] = useState('Français')
  const [loading, setLoading] = useState(false)
  const [variants, setVariants] = useState<Variant[]>([])
  const [error, setError] = useState<string | null>(null)
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)

  async function generate() {
    if (!clientName.trim() || !brief.trim()) {
      setError('Remplis le nom du contact et le brief.')
      return
    }
    setError(null)
    setLoading(true)
    setVariants([])

    try {
      const res = await fetch('/api/agents/contenu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, clientName, brief, tone, platform, language }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setVariants(data.variants)
    } catch (e: any) {
      setError(e.message || 'Erreur lors de la génération.')
    }
    setLoading(false)
  }

  async function copyVariant(text: string, idx: number) {
    await navigator.clipboard.writeText(text)
    setCopiedIdx(idx)
    setTimeout(() => setCopiedIdx(null), 2000)
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title={<>Agent <b>contenu</b></>}
        subtitle="Génère du contenu professionnel pour tes contacts en secondes"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Formulaire */}
        <div className="lg:col-span-2 space-y-5">
          {/* Modes */}
          <BentoCard>
            <label className="label mb-1.5">Type de contenu</label>
            <PillTabs
              aria-label="Type de contenu"
              active={mode}
              onChange={setMode}
              items={MODES.map(m => ({ key: m.id, label: <span className="inline-flex items-center gap-1.5">{m.icon} {m.label}</span> }))}
            />
          </BentoCard>

          {/* Champs */}
          <BentoCard className="space-y-4">
            <div>
              <label className="label">Contact / marque</label>
              <input
                className="input"
                placeholder="ex: Café Nouveau, Restaurant Bella..."
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
              />
            </div>

            <div>
              <label className="label">Brief</label>
              <textarea
                className="textarea"
                rows={4}
                placeholder="Décris ce que tu veux communiquer... ex: lancement d'un nouveau menu, promo 20%, ouverture d'un nouveau local..."
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Plateforme</label>
                <select className="select" value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  {PLATFORMS.map((p) => <option key={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Langue</label>
                <select className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option>Français</option>
                  <option>English</option>
                  <option>Bilingue</option>
                </select>
              </div>
            </div>
          </BentoCard>

          {error && (
            <div className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <PrimaryButton onClick={generate} disabled={loading} className="w-full justify-center py-3">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'L\'agent rédige...' : 'Générer le contenu'}
          </PrimaryButton>
        </div>

        {/* Ton sidebar */}
        <div>
          <BentoCard>
            <label className="label mb-1.5">Ton de la marque</label>
            <div className="space-y-1.5">
              {TONES.map((t) => (
                <button
                  key={t}
                  onClick={() => setTone(t)}
                  className={`w-full text-left px-3 py-2 rounded-full text-sm transition-colors ${
                    tone === t
                      ? 'bg-[#0B0B0F] text-white font-bold'
                      : 'text-gray-600 hover:bg-[#F0F1F3]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </BentoCard>
        </div>
      </div>

      {/* Résultats */}
      {variants.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-extrabold text-[#0B0B0F]">{variants.length} variantes générées</h2>
            <SecondaryButton onClick={generate}>
              <RefreshCw className="w-3.5 h-3.5" />
              Régénérer
            </SecondaryButton>
          </div>

          {variants.map((v, i) => (
            <BentoCard key={i} className="relative">
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className={`badge text-xs ${
                  i === 0 ? 'badge-blue' : i === 1 ? 'badge-green' : 'badge-purple'
                }`}>
                  Option {i + 1}
                </span>
                <button
                  onClick={() => copyVariant(v.body, i)}
                  className="flex items-center gap-1 text-xs py-1 px-2 flex-shrink-0 rounded-full text-gray-400 hover:text-[#0B0B0F] hover:bg-[#F0F1F3] transition-colors"
                >
                  {copiedIdx === i ? (
                    <><Check className="w-3.5 h-3.5 text-green-600" /> Copié</>
                  ) : (
                    <><Copy className="w-3.5 h-3.5" /> Copier</>
                  )}
                </button>
              </div>
              <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{v.body}</p>
            </BentoCard>
          ))}
        </div>
      )}
    </div>
  )
}

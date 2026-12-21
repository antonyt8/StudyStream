import React, { useEffect, useState, useMemo } from 'react';
import { Flashcard, Course } from '../types';
import { useFeedback } from '../components/common/FeedbackProvider';
import {
  Layers,
  Plus,
  RotateCw,
  Trash2,
  CheckCircle2,
  Sparkles,
  BookOpen,
  X,
  Clock,
  Maximize2,
  Search,
  Edit3,
  Download,
  Upload
} from 'lucide-react';

export const FlashcardsPage: React.FC = () => {
  const { toast } = useFeedback();
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'review' | 'manage'>('review');
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Create modal
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [newCourseId, setNewCourseId] = useState<string>('');
  const [newFront, setNewFront] = useState<string>('');
  const [newBack, setNewBack] = useState<string>('');
  const [creating, setCreating] = useState<boolean>(false);

  // Edit modal
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);
  const [editFront, setEditFront] = useState<string>('');
  const [editBack, setEditBack] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  const loadData = async () => {
    setLoading(true);
    try {
      if (window.api) {
        const [allCards, allCourses] = await Promise.all([
          window.api.listFlashcards(),
          window.api.listCourses()
        ]);
        setCards(allCards);
        setCourses(allCourses);
        if (!newCourseId && allCourses.length > 0) {
          setNewCourseId(allCourses[0].id);
        }
      }
    } catch (err) {
      console.error('Error loading flashcards:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (selectedCourseId !== 'all' && c.course_id !== selectedCourseId) return false;
      if (q) {
        return (
          c.front_text.toLowerCase().includes(q) ||
          c.back_text.toLowerCase().includes(q) ||
          (c.course_title || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cards, selectedCourseId, searchQuery]);

  const handleOpenEdit = (card: Flashcard) => {
    setEditingCard(card);
    setEditFront(card.front_text);
    setEditBack(card.back_text);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard || !editFront.trim() || !editBack.trim() || !window.api?.updateFlashcard) return;
    setSavingEdit(true);
    try {
      const updated = await window.api.updateFlashcard({
        id: editingCard.id,
        frontText: editFront,
        backText: editBack
      });
      if (updated) {
        setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      }
      setEditingCard(null);
      toast.success('Flashcard atualizado!');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao atualizar flashcard');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportAnki = () => {
    if (filteredCards.length === 0) {
      toast.info('Nenhum flashcard para exportar neste filtro.');
      return;
    }
    const cleanField = (s: string) => s.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
    const lines = filteredCards.map((c) => {
      const tag = (c.course_title || 'StudyStream').replace(/\s+/g, '_');
      return `${cleanField(c.front_text)}\t${cleanField(c.back_text)}\t${tag}`;
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/tab-separated-values;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studystream-flashcards-anki-${new Date().toISOString().slice(0, 10)}.tsv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${filteredCards.length} flashcard(s) exportado(s) para Anki (.tsv)!`);
  };

  const handleImportAnki = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !window.api?.createFlashcard) return;

    const targetCourseId = selectedCourseId !== 'all' ? selectedCourseId : courses[0]?.id;
    if (!targetCourseId) {
      toast.error('Adicione ao menos um curso antes de importar flashcards.');
      return;
    }

    try {
      const text = await file.text();
      const rows = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
      let imported = 0;
      for (const row of rows) {
        const sep = row.includes('\t') ? '\t' : ';';
        const parts = row.split(sep);
        if (parts.length < 2) continue;
        const front = parts[0].replace(/<br\s*\/?>/gi, '\n').trim();
        const back = parts[1].replace(/<br\s*\/?>/gi, '\n').trim();
        if (!front || !back) continue;
        const created = await window.api.createFlashcard({
          courseId: targetCourseId,
          frontText: front,
          backText: back
        });
        setCards((prev) => [created, ...prev]);
        imported++;
      }
      toast.success(`${imported} flashcard(s) importado(s) com sucesso!`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao importar arquivo Anki.');
    }
  };

  const dueCards = useMemo(() => {
    const now = Date.now();
    return filteredCards.filter((c) => new Date(c.next_review_at).getTime() <= now);
  }, [filteredCards]);

  const currentCard = dueCards[0] || null;

  const handleReview = async (rating: 'again' | 'hard' | 'good' | 'easy') => {
    if (!currentCard || !window.api) return;
    try {
      const updated = await window.api.reviewFlashcard({ id: currentCard.id, rating });
      setIsFlipped(false);
      if (updated) {
        setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      } else {
        loadData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseId || !newFront.trim() || !newBack.trim() || !window.api) return;
    setCreating(true);
    try {
      const created = await window.api.createFlashcard({
        courseId: newCourseId,
        frontText: newFront,
        backText: newBack
      });
      setCards((prev) => [created, ...prev]);
      setNewFront('');
      setNewBack('');
      setIsCreateOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao criar flashcard');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.api) return;
    try {
      await window.api.deleteFlashcard(id);
      setCards((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  const predictNextDays = (card: Flashcard, rating: 'again' | 'hard' | 'good' | 'easy'): number => {
    const reps = card.repetitions || 0;
    const interval = card.interval_days || 0;
    const ef = card.ease_factor || 2.5;
    if (rating === 'again') return 1;
    if (rating === 'hard') return reps === 0 ? 1 : Math.max(2, Math.round(interval * 1.2));
    if (rating === 'good') return reps === 0 ? 1 : reps === 1 ? 6 : Math.max(1, Math.round(interval * ef));
    return reps === 0 ? 4 : Math.max(2, Math.round(interval * ef * 1.3));
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-8 space-y-6 select-none">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-primary-400" />
            Flashcards & Revisão Espaçada (SRS)
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Sistema estilo Anki (SM-2) para fixação ativa com seus resumos e prints de aula.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar card..."
              className="bg-background-subtle border border-border rounded-xl pl-8 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-primary-500 w-44"
            />
          </div>

          <select
            value={selectedCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setIsFlipped(false);
            }}
            className="bg-background-subtle border border-border rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-primary-500"
          >
            <option value="all">Todos os Cursos ({cards.length})</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <div className="flex bg-background-subtle p-1 rounded-xl border border-border">
            <button
              onClick={() => setViewMode('review')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === 'review' ? 'bg-primary-600 text-white shadow-glow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Revisar ({dueCards.length})
            </button>
            <button
              onClick={() => setViewMode('manage')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === 'manage' ? 'bg-primary-600 text-white shadow-glow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Baralho ({filteredCards.length})
            </button>
          </div>

          <label
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-background-subtle hover:bg-background-elevated border border-border text-slate-200 text-xs font-semibold transition-all cursor-pointer"
            title="Importar flashcards de um arquivo .tsv ou .csv do Anki"
          >
            <Upload className="w-3.5 h-3.5 text-primary-400" />
            <span>Importar Anki</span>
            <input type="file" accept=".tsv,.csv,.txt" onChange={handleImportAnki} className="hidden" />
          </label>

          <button
            onClick={handleExportAnki}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-background-subtle hover:bg-background-elevated border border-border text-slate-200 text-xs font-semibold transition-all"
            title="Exportar baralho filtrado em formato .tsv compatível com Anki / AnkiDroid"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Exportar Anki</span>
          </button>

          <button
            onClick={() => setIsCreateOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-xs font-semibold shadow-glow transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Flashcard</span>
          </button>
        </div>
      </div>

      {/* Review Mode */}
      {viewMode === 'review' ? (
        currentCard ? (
          <div className="max-w-2xl mx-auto space-y-6 pt-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5 text-primary-400 font-semibold">
                <BookOpen className="w-3.5 h-3.5" />
                {currentCard.course_title}
                {currentCard.lesson_title ? ` • ${currentCard.lesson_title}` : ''}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                {dueCards.length} {dueCards.length === 1 ? 'restante' : 'restantes'} hoje
              </span>
            </div>

            {/* Card Container */}
            <div className="glass-card rounded-2xl border border-border p-8 min-h-[320px] flex flex-col justify-between shadow-2xl">
              <div className="space-y-4">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500">
                  Frente / Pergunta
                </span>
                <p className="text-lg font-semibold text-white whitespace-pre-wrap leading-relaxed">
                  {currentCard.front_text}
                </p>

                {currentCard.image_data && (
                  <div className="relative group max-w-md rounded-xl overflow-hidden border border-border">
                    <img
                      src={currentCard.image_data}
                      alt="Print da aula"
                      className="w-full max-h-56 object-contain bg-black cursor-pointer"
                      onClick={() => setZoomImage(currentCard.image_data || null)}
                    />
                    <button
                      onClick={() => setZoomImage(currentCard.image_data || null)}
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Ampliar imagem"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {isFlipped && (
                <div className="mt-6 pt-6 border-t border-border/80 space-y-2 animate-fadeIn">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-emerald-400">
                    Verso / Resposta
                  </span>
                  <p className="text-base text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {currentCard.back_text}
                  </p>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            {!isFlipped ? (
              <button
                onClick={() => setIsFlipped(true)}
                className="w-full py-3.5 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-bold text-sm shadow-glow flex items-center justify-center gap-2 transition-all"
              >
                <RotateCw className="w-4 h-4" />
                <span>Mostrar Resposta</span>
              </button>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <button
                  onClick={() => handleReview('again')}
                  className="py-3 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold text-xs flex flex-col items-center gap-1 transition-all"
                >
                  <span className="text-sm font-bold">Errei</span>
                  <span className="text-[10px] opacity-80">{predictNextDays(currentCard, 'again')} dia</span>
                </button>
                <button
                  onClick={() => handleReview('hard')}
                  className="py-3 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-semibold text-xs flex flex-col items-center gap-1 transition-all"
                >
                  <span className="text-sm font-bold">Difícil</span>
                  <span className="text-[10px] opacity-80">{predictNextDays(currentCard, 'hard')} dias</span>
                </button>
                <button
                  onClick={() => handleReview('good')}
                  className="py-3 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-semibold text-xs flex flex-col items-center gap-1 transition-all"
                >
                  <span className="text-sm font-bold">Bom</span>
                  <span className="text-[10px] opacity-80">{predictNextDays(currentCard, 'good')} dias</span>
                </button>
                <button
                  onClick={() => handleReview('easy')}
                  className="py-3 px-4 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 font-semibold text-xs flex flex-col items-center gap-1 transition-all"
                >
                  <span className="text-sm font-bold">Fácil</span>
                  <span className="text-[10px] opacity-80">{predictNextDays(currentCard, 'easy')} dias</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="glass-card rounded-2xl p-12 text-center max-w-lg mx-auto border border-border space-y-4 mt-8">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
              {filteredCards.length > 0 ? <CheckCircle2 className="w-8 h-8" /> : <Sparkles className="w-8 h-8" />}
            </div>
            <h3 className="text-lg font-bold text-white">
              {filteredCards.length > 0 ? 'Revisão do dia concluída!' : 'Nenhum flashcard criado ainda'}
            </h3>
            <p className="text-sm text-slate-400">
              {filteredCards.length > 0
                ? 'Todos os cartões deste filtro estão em dia. Volte amanhã para a próxima rodada de repetição espaçada.'
                : 'Crie cartões manualmente aqui ou clique em "+ Card" direto nas suas anotações dentro do player de vídeo.'}
            </p>
            <button
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-semibold text-sm shadow-glow"
            >
              <Plus className="w-4 h-4" />
              <span>Criar Primeiro Flashcard</span>
            </button>
          </div>
        )
      ) : (
        /* Manage Deck Mode */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCards.map((card) => {
            const isDue = new Date(card.next_review_at).getTime() <= Date.now();
            return (
              <div key={card.id} className="glass-card rounded-xl p-4 border border-border flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase text-primary-400 truncate">
                      {card.course_title}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenEdit(card)}
                        className="p-1 text-slate-500 hover:text-primary-400 transition-colors"
                        title="Editar card"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(card.id)}
                        className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                        title="Excluir card"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-white line-clamp-2">{card.front_text}</p>
                  <p className="text-xs text-slate-400 line-clamp-2">{card.back_text}</p>
                  {card.image_data && (
                    <img
                      src={card.image_data}
                      alt="Print"
                      className="w-full h-24 object-cover rounded-lg border border-border cursor-pointer"
                      onClick={() => setZoomImage(card.image_data || null)}
                    />
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/60 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    Intervalo: {card.interval_days}d
                  </span>
                  <span className={isDue ? 'text-amber-400 font-semibold' : 'text-emerald-400'}>
                    {isDue ? 'Pronto p/ revisar' : `Próx: ${new Date(card.next_review_at).toLocaleDateString('pt-BR')}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Flashcard Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-card rounded-2xl border border-border w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Novo Flashcard</h3>
              <button onClick={() => setIsCreateOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Curso</label>
                <select
                  value={newCourseId}
                  onChange={(e) => setNewCourseId(e.target.value)}
                  required
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary-500"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Frente (Pergunta / Conceito)</label>
                <textarea
                  value={newFront}
                  onChange={(e) => setNewFront(e.target.value)}
                  rows={3}
                  required
                  placeholder="Ex: Quais são os remédios constitucionais do Art. 5º?"
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Verso (Resposta / Explicação)</label>
                <textarea
                  value={newBack}
                  onChange={(e) => setNewBack(e.target.value)}
                  rows={3}
                  required
                  placeholder="Habeas Corpus, Habeas Data, Mandado de Segurança..."
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl bg-background-subtle text-slate-300 text-xs font-semibold hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-xs font-semibold shadow-glow disabled:opacity-50"
                >
                  {creating ? 'Salvando...' : 'Salvar Flashcard'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Flashcard Modal */}
      {editingCard && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-card rounded-2xl border border-border w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Editar Flashcard</h3>
              <button onClick={() => setEditingCard(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Frente (Pergunta)</label>
                <textarea
                  value={editFront}
                  onChange={(e) => setEditFront(e.target.value)}
                  rows={3}
                  required
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Verso (Resposta)</label>
                <textarea
                  value={editBack}
                  onChange={(e) => setEditBack(e.target.value)}
                  rows={3}
                  required
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCard(null)}
                  className="px-4 py-2 rounded-xl bg-background-subtle text-slate-300 text-xs font-semibold hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-xs font-semibold shadow-glow disabled:opacity-50"
                >
                  {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Zoom Image Modal */}
      {zoomImage && (
        <div
          className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-6 cursor-pointer"
          onClick={() => setZoomImage(null)}
        >
          <img src={zoomImage} alt="Print ampliado" className="max-w-full max-h-full rounded-xl shadow-2xl" />
        </div>
      )}
    </div>
  );
};

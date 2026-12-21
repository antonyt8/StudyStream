import { AppLogger } from './app-logger';

export interface OllamaStatus {
  available: boolean;
  models: string[];
  message: string;
}

export class OllamaService {
  private static instance: OllamaService | null = null;
  private baseUrl = 'http://127.0.0.1:11434';
  private logger = AppLogger.getInstance();

  private constructor() {}

  public static getInstance(): OllamaService {
    if (!OllamaService.instance) {
      OllamaService.instance = new OllamaService();
    }
    return OllamaService.instance;
  }

  public async getStatus(): Promise<OllamaStatus> {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(2500)
      });
      if (!res.ok) {
        return { available: false, models: [], message: `Ollama respondeu HTTP ${res.status}` };
      }
      const data: any = await res.json();
      const models = Array.isArray(data?.models) ? data.models.map((m: any) => String(m.name)) : [];
      return {
        available: models.length > 0,
        models,
        message: models.length > 0
          ? `Ollama ativo (${models[0]})`
          : 'Ollama rodando, mas nenhum modelo instalado (ex: ollama pull llama3.2).'
      };
    } catch {
      return {
        available: false,
        models: [],
        message: 'Ollama offline em http://127.0.0.1:11434. Inicie o Ollama para resumir aulas com IA local.'
      };
    }
  }

  private async generate(prompt: string, model?: string): Promise<string> {
    const status = await this.getStatus();
    if (!status.available) {
      throw new Error(status.message);
    }
    const chosenModel = model || status.models[0];
    const res = await fetch(`${this.baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: chosenModel,
        prompt,
        stream: false
      }),
      signal: AbortSignal.timeout(120000)
    });
    if (!res.ok) {
      throw new Error(`Ollama erro HTTP ${res.status}`);
    }
    const data: any = await res.json();
    return String(data?.response || '').trim();
  }

  public async summarizeTranscript(transcriptText: string, lessonTitle: string, model?: string): Promise<string> {
    const clipped = transcriptText.slice(0, 14000);
    const prompt = `Você é um tutor de estudos. Resuma a transcrição da aula "${lessonTitle}" em português brasileiro com tópicos claros, pontos-chave de prova/concurso e definições importantes:\n\n${clipped}`;
    try {
      return await this.generate(prompt, model);
    } catch (err: any) {
      this.logger.error('[Ollama] Falha ao resumir transcrição', err);
      throw err;
    }
  }

  public async generateFlashcards(
    transcriptText: string,
    lessonTitle: string,
    model?: string
  ): Promise<Array<{ front: string; back: string }>> {
    const clipped = transcriptText.slice(0, 12000);
    const prompt = `Com base na aula "${lessonTitle}", gere exatamente 5 flashcards de estudo em português no formato JSON puro (um array de objetos com chaves "front" e "back", sem texto fora do JSON):\n\n${clipped}`;
    try {
      const raw = await this.generate(prompt, model);
      const match = raw.match(/\[[\s\S]*\]/);
      if (!match) throw new Error('Resposta do modelo não trouxe JSON válido de flashcards.');
      const parsed = JSON.parse(match[0]);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item) => item && typeof item.front === 'string' && typeof item.back === 'string')
        .map((item) => ({ front: item.front.trim(), back: item.back.trim() }))
        .slice(0, 8);
    } catch (err: any) {
      this.logger.error('[Ollama] Falha ao gerar flashcards', err);
      throw err;
    }
  }

  public async generateQuiz(
    transcriptText: string,
    lessonTitle: string,
    model?: string
  ): Promise<Array<{ question: string; options: string[]; correctIndex: number }>> {
    const clipped = transcriptText.slice(0, 12000);
    const prompt = `Com base na aula "${lessonTitle}", gere 5 questões de múltipla escolha (4 alternativas cada) em português no formato JSON puro (array de objetos com "question": string, "options": string[4], "correctIndex": number 0..3):\n\n${clipped}`;
    try {
      const raw = await this.generate(prompt, model);
      const match = raw.match(/\[[\s\S]*\]/);
      if (!match) throw new Error('Resposta do modelo não trouxe JSON válido de simulado.');
      const parsed = JSON.parse(match[0]);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (item) =>
            item &&
            typeof item.question === 'string' &&
            Array.isArray(item.options) &&
            item.options.length >= 2 &&
            typeof item.correctIndex === 'number'
        )
        .map((item) => ({
          question: item.question.trim(),
          options: item.options.slice(0, 4).map((o: any) => String(o).trim()),
          correctIndex: Math.max(0, Math.min(3, Math.floor(item.correctIndex)))
        }))
        .slice(0, 5);
    } catch (err: any) {
      this.logger.error('[Ollama] Falha ao gerar simulado', err);
      throw err;
    }
  }
}

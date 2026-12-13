import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { AvatarMeasurements } from '../../types/body';
import {
  AIProviderError,
  LlamaCppProvider,
  type AIModelInfo,
  type BodyEstimate,
  type ProviderHealth,
} from '../../lib/ai/llama-cpp';
import { bodyParametersToMeasurements } from '../../lib/ai/bodyParameters';

export interface PhotoToMannequinProps {
  measurements: AvatarMeasurements;
  onApplyMeasurements: (measurements: AvatarMeasurements) => void;
}

type HealthState = 'idle' | 'checking' | 'ok' | 'error';
type AnalysisState = 'idle' | 'loading' | 'success' | 'error';

interface PreparedPhoto {
  previewUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  fileName: string;
  originalBytes: number;
}

const ENDPOINT_STORAGE_KEY = 'ai-studio.llama-cpp-endpoint';
const MODEL_STORAGE_KEY = 'ai-studio.llama-cpp-model';
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const readStoredValue = (key: string, fallback: string) => {
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
};

const storeValue = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be disabled; the session still works.
  }
};

const DEFAULT_LLAMA_CPP_URL = 'http://127.0.0.1:8080';

const defaultEndpoint = () => {
  const fromEnv = import.meta.env.VITE_LLAMA_CPP_BASE_URL;
  const stored = readStoredValue(ENDPOINT_STORAGE_KEY, '');
  // Older builds stored the Ollama port. Ignore it so the field follows the
  // llama.cpp default instead of silently probing the retired provider.
  const usableStored = stored.includes(':11434') ? '' : stored;
  return (
    usableStored ||
    (typeof fromEnv === 'string' && fromEnv.trim() !== '' ? fromEnv : DEFAULT_LLAMA_CPP_URL)
  );
};

const formatBytes = (bytes: number) => {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatModelSize = (bytes?: number) => {
  if (!bytes) return '';
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
};

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Снимката не може да бъде прочетена.'));
    image.src = url;
  });

/**
 * Re-encodes the photo before it leaves the browser. This strips metadata and
 * caps the payload sent to the local model; the original file is not uploaded.
 */
async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Изберете файл със снимка (JPEG, PNG или WebP).');
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error('Снимката е по-голяма от 10 MB. Изберете по-малък файл.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const maxSide = 1024;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Браузърът не може да обработи снимката.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const previewUrl = canvas.toDataURL('image/jpeg', 0.86);
    const base64 = previewUrl.split(',')[1];
    if (!base64) throw new Error('Снимката не може да бъде кодирана.');

    return {
      previewUrl,
      base64,
      mimeType: 'image/jpeg',
      width,
      height,
      fileName: file.name,
      originalBytes: file.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const errorMessage = (error: unknown) => {
  if (error instanceof AIProviderError) {
    const details = error.details ? ` ${error.details}` : '';
    return `${error.message}${details}`;
  }
  return error instanceof Error ? error.message : 'Неочаквана грешка.';
};

export function PhotoToMannequin({
  measurements,
  onApplyMeasurements,
}: PhotoToMannequinProps) {
  const [endpoint, setEndpoint] = useState(defaultEndpoint);
  const [healthState, setHealthState] = useState<HealthState>('idle');
  const [health, setHealth] = useState<ProviderHealth | null>(null);
  const [healthError, setHealthError] = useState('');
  const [models, setModels] = useState<AIModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState(() =>
    readStoredValue(MODEL_STORAGE_KEY, '')
  );
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [photoLoading, setPhotoLoading] = useState(false);
  const [analysisState, setAnalysisState] = useState<AnalysisState>('idle');
  const [estimate, setEstimate] = useState<BodyEstimate | null>(null);
  const [analysisError, setAnalysisError] = useState('');
  const [appliedMessage, setAppliedMessage] = useState('');
  const [testState, setTestState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [testMessage, setTestMessage] = useState('');
  const [testRaw, setTestRaw] = useState('');

  const healthAbort = useRef<AbortController | null>(null);
  const analysisAbort = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      healthAbort.current?.abort();
      analysisAbort.current?.abort();
    };
  }, []);

  const selectedInfo = models.find((model) => model.name === selectedModel);
  const visionModels = models.filter((model) => model.supportsVision);
  const providerReady = healthState === 'ok' && selectedInfo?.supportsVision === true;

  const availability = (() => {
    if (healthState === 'checking') {
      return { tone: 'info', text: 'Проверяваме локалния llama.cpp доставчик…' };
    }
    if (healthState === 'error') {
      return { tone: 'error', text: healthError };
    }
    if (healthState === 'ok' && models.length === 0) {
      return { tone: 'warning', text: 'llama.cpp работи, но няма инсталирани модели.' };
    }
    if (healthState === 'ok' && visionModels.length === 0) {
      return {
        tone: 'warning',
        text: 'llama.cpp работи, но няма модел с vision поддръжка. Анализът на снимка е недостъпен; използвайте ръчните размери.',
      };
    }
    if (providerReady) {
      return {
        tone: 'ready',
        text: `Готово: ${selectedInfo?.name} поддържа vision. Снимката се изпраща само до ${endpoint}.`,
      };
    }
    return {
      tone: 'info',
      text: 'Проверете локалния доставчик, за да видите дали има инсталиран vision модел.',
    };
  })();

  const checkProvider = async () => {
    healthAbort.current?.abort();
    const controller = new AbortController();
    healthAbort.current = controller;
    setHealthState('checking');
    setHealthError('');
    setHealth(null);
    setModels([]);

    try {
      const provider = new LlamaCppProvider({ baseUrl: endpoint });
      const result = await provider.checkHealth(controller.signal);
      if (controller.signal.aborted) return;
      setHealth(result);
      setModels(result.models);
      const currentModelExists = result.models.some((model) => model.name === selectedModel);
      const nextModel = currentModelExists
        ? selectedModel
        : (result.models.find((model) => model.supportsVision) ?? result.models[0])?.name ?? '';
      setSelectedModel(nextModel);
      if (nextModel) storeValue(MODEL_STORAGE_KEY, nextModel);
      storeValue(ENDPOINT_STORAGE_KEY, endpoint.trim());
      setHealthState('ok');
    } catch (error) {
      if (controller.signal.aborted) return;
      setHealthState('error');
      setHealthError(errorMessage(error));
    }
  };

  const handleModelChange = (value: string) => {
    setSelectedModel(value);
    storeValue(MODEL_STORAGE_KEY, value);
    setEstimate(null);
    setAnalysisState('idle');
    setAppliedMessage('');
    setTestState('idle');
    setTestMessage('');
    setTestRaw('');
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoError('');
    setPhotoLoading(true);
    setEstimate(null);
    setAnalysisState('idle');
    setAnalysisError('');
    setAppliedMessage('');
    try {
      const prepared = await preparePhoto(file);
      setPhoto(prepared);
    } catch (error) {
      setPhoto(null);
      setPhotoError(errorMessage(error));
    } finally {
      setPhotoLoading(false);
    }
  };

  const analyzePhoto = async () => {
    if (!photo || !providerReady) return;
    analysisAbort.current?.abort();
    const controller = new AbortController();
    analysisAbort.current = controller;
    setAnalysisState('loading');
    setAnalysisError('');
    setEstimate(null);
    setAppliedMessage('');

    try {
      const provider = new LlamaCppProvider({ baseUrl: endpoint, model: selectedModel });
      const result = await provider.analyzePhoto({
        imageBase64: photo.base64,
        mimeType: photo.mimeType,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setEstimate(result);
      setAnalysisState('success');
    } catch (error) {
      if (controller.signal.aborted) return;
      setAnalysisState('error');
      setAnalysisError(errorMessage(error));
    }
  };

  const cancelAnalysis = () => {
    analysisAbort.current?.abort();
    setAnalysisState('idle');
    setAnalysisError('Анализът е прекъснат от потребителя.');
  };

  const applyEstimate = () => {
    if (!estimate) return;
    onApplyMeasurements(bodyParametersToMeasurements(estimate.parameters));
    setAppliedMessage('Приблизителните мерки са приложени към процедурния манекен.');
  };

  const testSchema = async () => {
    if (!selectedModel) return;
    setTestState('loading');
    setTestMessage('');
    setTestRaw('');
    try {
      const provider = new LlamaCppProvider({ baseUrl: endpoint, model: selectedModel });
      const result = await provider.testStructuredOutput({ measurements });
      setTestState('success');
      setTestMessage(
        `Валиден JSON по схема v${result.parameters.schemaVersion} за ${result.durationMs} мс.`
      );
      setTestRaw(result.raw);
    } catch (error) {
      setTestState('error');
      setTestMessage(errorMessage(error));
    }
  };

  return (
    <section id="ai-photo" className="ai-photo" aria-labelledby="ai-photo-title">
      <div className="ai-photo__intro">
        <p className="ai-section-eyebrow">Локален workflow · демо</p>
        <h2 id="ai-photo-title" className="ai-section-title">
          Снимка към манекен
        </h2>
        <p className="ai-section-copy">
          Качете една фронтална снимка и локален vision модел може да предложи приблизителни
          мерки. Те оформят същия процедурен 3D манекен. Това не е 3D реконструкция и не
          създава реалистичен аватар от една снимка.
        </p>
        <ol className="ai-photo__steps">
          <li><span>1</span>Снимка с цялото тяло</li>
          <li><span>2</span>Локален llama.cpp анализ</li>
          <li><span>3</span>Валидирани мерки</li>
          <li><span>4</span>Процедурен манекен</li>
        </ol>
        <div className="ai-photo__guidance">
          <p className="ai-photo__guidance-title">За по-полезен резултат</p>
          <ul>
            <li>Застанете фронтално, с цялото тяло в кадър.</li>
            <li>Използвайте равномерна светлина и неутрален фон.</li>
            <li>Плътно прилепнал силует показва пропорциите по-ясно.</li>
            <li>Без чанти, други хора или силно разкроени дрехи.</li>
          </ul>
        </div>
        <p className="ai-photo__privacy">
          Снимката се преоразмерява в браузъра и се изпраща само до въведения от вас адрес.
          Публично разгърнато копие няма достъп до компютъра ви; там анализът остава
          недостъпен до свързване на отдалечен доставчик.
        </p>
      </div>

      <div className="ai-photo__workflow">
        <div className="ai-photo__upload">
          <div className={`ai-photo__dropzone${photo ? ' has-photo' : ''}`}>
            {photo ? (
              <>
                <img src={photo.previewUrl} alt="Преглед на избраната снимка" />
                <span className="ai-photo__photo-meta">
                  {photo.width}×{photo.height} · {formatBytes(photo.originalBytes)}
                </span>
              </>
            ) : (
              <>
                <span className="ai-photo__dropzone-icon" aria-hidden="true">
                  <svg width="34" height="34" viewBox="0 0 32 32" fill="none">
                    <rect x="3.5" y="5.5" width="25" height="21" rx="5" stroke="currentColor" strokeWidth="1.6" />
                    <circle cx="11" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.6" />
                    <path d="m6 23 6.5-6 4.5 4 3-2.5 6 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <p className="ai-photo__dropzone-title">Качете фронтална снимка</p>
                <p className="ai-photo__dropzone-copy">JPEG, PNG или WebP · до 10 MB</p>
              </>
            )}
          </div>

          <input
            ref={fileInputRef}
            id="ai-photo-input"
            className="sr-only"
            type="file"
            accept="image/*"
            onChange={handleFileChange}
          />
          <div className="ai-photo__upload-actions">
            <button
              type="button"
              className="ai-btn ai-btn--secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={photoLoading}
            >
              {photoLoading ? 'Обработка…' : photo ? 'Смени снимката' : 'Избери снимка'}
            </button>
            {photo && (
              <button
                type="button"
                className="ai-photo__remove"
                onClick={() => {
                  setPhoto(null);
                  setEstimate(null);
                  setAnalysisState('idle');
                  setAnalysisError('');
                  setAppliedMessage('');
                }}
              >
                Премахни
              </button>
            )}
          </div>
          {photoError && <p className="ai-photo__error" role="alert">{photoError}</p>}

          <p className="ai-photo__filename">
            {photo ? photo.fileName : 'Няма избрана снимка.'}
          </p>
        </div>

        <div className="ai-photo__analysis">
          <div className={`ai-availability ai-availability--${availability.tone}`} role="status">
            <span className="ai-availability__dot" aria-hidden="true" />
            <span>{availability.text}</span>
          </div>

          <div className="ai-provider-form">
            <label className="ai-provider-form__label" htmlFor="ai-llama-cpp-endpoint">
              Локален llama.cpp адрес
            </label>
            <div className="ai-provider-form__row">
              <input
                id="ai-llama-cpp-endpoint"
                className="ai-provider-form__input"
                type="url"
                spellCheck={false}
                value={endpoint}
                onChange={(event) => setEndpoint(event.target.value)}
                placeholder={DEFAULT_LLAMA_CPP_URL}
                disabled={healthState === 'checking'}
              />
              <button
                type="button"
                className="ai-btn ai-btn--secondary"
                onClick={checkProvider}
                disabled={healthState === 'checking' || endpoint.trim() === ''}
              >
                {healthState === 'checking' ? 'Проверка…' : 'Провери'}
              </button>
            </div>

            <label className="ai-provider-form__label" htmlFor="ai-llama-cpp-model">
              Модел
            </label>
            <select
              id="ai-llama-cpp-model"
              className="ai-provider-form__select"
              value={selectedModel}
              onChange={(event) => handleModelChange(event.target.value)}
              disabled={models.length === 0}
            >
              <option value="">
                {healthState === 'ok' ? 'Няма модели' : 'Проверете доставчика'}
              </option>
              {models.map((model) => (
                <option key={model.name} value={model.name}>
                  {model.name}
                  {model.supportsVision ? ' · vision' : ' · без vision'}
                  {model.sizeBytes ? ` · ${formatModelSize(model.sizeBytes)}` : ''}
                </option>
              ))}
            </select>

            {health && (
              <p className="ai-provider-form__meta">
                llama.cpp {health.version} · {models.length} модела · {visionModels.length} с
                vision · {health.latencyMs} мс
              </p>
            )}
            {selectedInfo && (
              <div className="ai-model-tags" aria-label="Възможности на модела">
                {selectedInfo.capabilities.length > 0 ? (
                  selectedInfo.capabilities.map((capability) => (
                    <span key={capability} className="ai-model-tag">{capability}</span>
                  ))
                ) : (
                  <span className="ai-model-tag">неизвестни възможности</span>
                )}
                {!selectedInfo.supportsVision && (
                  <span className="ai-model-tag ai-model-tag--warning">без vision</span>
                )}
              </div>
            )}
          </div>

          <div className="ai-photo__actions">
            {analysisState === 'loading' ? (
              <button type="button" className="ai-btn ai-btn--primary" onClick={cancelAnalysis}>
                Прекъсни анализа
              </button>
            ) : (
              <button
                type="button"
                className="ai-btn ai-btn--primary"
                onClick={analyzePhoto}
                disabled={!photo || !providerReady}
              >
                Анализирай снимката
              </button>
            )}
            {analysisState === 'loading' && (
              <span className="ai-photo__loading" role="status">
                <span className="ai-spinner" aria-hidden="true" />
                Моделът обработва снимката. Първото зареждане може да отнеме минута.
              </span>
            )}
          </div>

          {analysisState === 'error' && (
            <div className="ai-photo__error-block" role="alert">
              <p>{analysisError}</p>
              <button type="button" className="ai-photo__retry" onClick={analyzePhoto}>
                Опитай отново
              </button>
            </div>
          )}

          {estimate && (
            <div className="ai-estimate">
              <div className="ai-estimate__head">
                <p className="ai-estimate__title">Приблизителни мерки</p>
                <span className="ai-estimate__confidence">
                  увереност {Math.round(estimate.parameters.confidence * 100)}%
                </span>
              </div>
              <dl className="ai-estimate__grid">
                <div><dt>Височина</dt><dd>{estimate.parameters.height} см</dd></div>
                <div><dt>Тегло</dt><dd>{estimate.parameters.weight} кг</dd></div>
                <div><dt>Гърди</dt><dd>{estimate.parameters.chest} см</dd></div>
                <div><dt>Талия</dt><dd>{estimate.parameters.waist} см</dd></div>
                <div><dt>Ханш</dt><dd>{estimate.parameters.hip} см</dd></div>
              </dl>
              <p className="ai-estimate__meta">
                {estimate.model} · {Math.round(estimate.durationMs / 100) / 10} с · схема v
                {estimate.parameters.schemaVersion}
              </p>
              {estimate.parameters.confidence < 0.5 && (
                <p className="ai-estimate__warning">
                  Ниска увереност: снимката може да не е подходяща. Проверете мерките
                  ръчно, преди да ги приложите.
                </p>
              )}
              {estimate.parameters.notes && (
                <p className="ai-estimate__notes">Бележка от модела: {estimate.parameters.notes}</p>
              )}
              <div className="ai-estimate__actions">
                <button type="button" className="ai-btn ai-btn--primary" onClick={applyEstimate}>
                  Приложи към манекена
                </button>
                <details className="ai-raw">
                  <summary>Суров JSON</summary>
                  <pre>{estimate.raw}</pre>
                </details>
              </div>
              {appliedMessage && <p className="ai-estimate__applied" role="status">{appliedMessage}</p>}
            </div>
          )}

          <details className="ai-diagnostics">
            <summary>Диагностика на доставчика</summary>
            <p>
              Тестът изисква избран модел и проверява само JSON схемата. Не изпраща снимка
              и не променя размерите на манекена.
            </p>
            <div className="ai-diagnostics__actions">
              <button
                type="button"
                className="ai-btn ai-btn--secondary"
                onClick={testSchema}
                disabled={!selectedModel || testState === 'loading'}
              >
                {testState === 'loading' ? 'Тестване…' : 'Тествай JSON схемата'}
              </button>
            </div>
            {testMessage && (
              <p
                className={`ai-diagnostics__status${testState === 'error' ? ' is-error' : ''}`}
                role="status"
              >
                {testMessage}
              </p>
            )}
            {testRaw && <pre className="ai-diagnostics__raw">{testRaw}</pre>}
            <p className="ai-diagnostics__note">
              Provider: директно llama.cpp OpenAI-съвместимо HTTP API (/v1). За анализ на
              снимка е нужен vision модел с mmproj; текстовите модели могат да минат само
              JSON теста. Локалният адрес не се публикува.
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}

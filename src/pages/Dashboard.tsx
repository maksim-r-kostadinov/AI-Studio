import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  MannequinViewer,
  type GarmentId,
} from '../components/features/MannequinViewer';
import { MeasurementPanel } from '../components/features/MeasurementPanel';
import { PhotoToMannequin } from '../components/features/PhotoToMannequin';
import {
  DEFAULT_MEASUREMENTS,
  areMeasurementsValid,
  type AvatarMeasurements,
  type MeasurementKey,
} from '../types/body';

export interface DashboardProps {
  title: string;
}

type GarmentCategory = 'upper' | 'lower' | 'other';

interface WardrobeItem {
  id: string;
  garmentId?: GarmentId;
  name: string;
  size: string;
  store: string;
  category: GarmentCategory;
  source: 'demo' | 'upload';
  photoUrl?: string;
}

type WardrobeFilter = 'all' | 'worn' | 'available' | 'removed';
type DialogKind = 'tips' | 'add' | null;

const DEMO_WARDROBE: WardrobeItem[] = [
  { id: 'jacket', garmentId: 'jacket', name: 'Зимно яке', size: 'M', store: 'SportDepot', category: 'upper', source: 'demo' },
  { id: 'jeans', garmentId: 'jeans', name: 'Дънки', size: '34', store: 'GANG', category: 'lower', source: 'demo' },
  { id: 'blouse', garmentId: 'blouse', name: 'Дамска блуза', size: 'S', store: 'Reserved', category: 'upper', source: 'demo' },
];

const UPPER_GARMENTS: GarmentId[] = ['jacket', 'blouse'];

const FILTER_OPTIONS: Array<{ value: WardrobeFilter; label: string }> = [
  { value: 'all', label: 'Всички' },
  { value: 'worn', label: 'Облечени' },
  { value: 'available', label: 'Свободни' },
  { value: 'removed', label: 'Премахнати' },
];

const CATEGORY_OPTIONS: Array<{ value: GarmentCategory; label: string }> = [
  { value: 'upper', label: 'Горна част' },
  { value: 'lower', label: 'Долна част' },
  { value: 'other', label: 'Друго' },
];

const MAX_GARMENT_PHOTO_BYTES = 10 * 1024 * 1024;

function IconInfo() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10 9v5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="10" cy="6.2" r="0.9" fill="currentColor" />
    </svg>
  );
}

function IconFilter() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M3 4.5h14l-5.4 6v4.7l-3.2 1.6v-6.3L3 4.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconMenu() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M3 5h12M3 9h12M3 13h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconLink() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6.2 9.8 9.8 6.2M7 4.4 8.3 3a3 3 0 0 1 4.2 4.2L11.2 8.5M9 11.6 7.7 13a3 3 0 0 1-4.2-4.2l1.3-1.3"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconZoomIn() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M10.7 10.7 14 14M7 4.6v4.8M4.6 7h4.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function IconZoomOut() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M10.7 10.7 14 14M4.6 7h4.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function LogoMark() {
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
      <path
        d="M5.5 3.20834L25.6667 2.29167C35.2917 1.83334 41.25 5.95834 41.25 12.8333C41.25 18.7917 36.6667 21.5417 29.7917 23.375C20.625 25.6667 11.9167 26.125 2.75 30.7083L5.5 22V3.20834ZM14.6667 10.5417V20.1667L24.2917 17.4167C28.875 16.0417 31.625 15.125 31.625 12.8333C31.625 10.5417 29.3333 9.625 25.6667 10.0833L14.6667 10.5417Z"
        fill="#E0CBF5"
      />
      <path
        d="M5.5 33C12.8333 27.9583 21.0833 27.9583 27.9583 25.6667L34.8333 22.4583C39.4167 24.2917 42.1667 27.5 41.7083 32.5417C41.25 38.9583 35.2917 42.1667 26.125 42.1667H5.5V33ZM14.6667 33V35.75H25.2083C29.7917 35.75 32.5417 34.375 32.5417 31.625C32.5417 29.7917 30.25 28.875 27.5 29.7917L14.6667 33Z"
        fill="#E0CBF5"
      />
    </svg>
  );
}

function GarmentThumbnail({ id }: { id: GarmentId }) {
  if (id === 'jacket') {
    return (
      <svg viewBox="0 0 69 69" aria-hidden="true">
        <rect width="69" height="69" rx="8" fill="#F7F3EF" />
        <path d="M20 19l7-4 7.5 4 7.5-4 7 4 6 11-6 3-1 21H21l-1-21-6-3Z" fill="#3F4257" />
        <path d="m27 19 7.5 5 7.5-5" fill="none" stroke="#8F8A98" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M34.5 24v26" stroke="#C9C3CE" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M34.5 31v3M34.5 38v3" stroke="#C9C3CE" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M21 44h9v3h-9z" fill="#4A4D66" />
        <path d="m20 19-3 8 6 2.5 3-7.5z" fill="#34374B" />
        <path d="m49 19 3 8-6 2.5-3-7.5z" fill="#34374B" />
      </svg>
    );
  }

  if (id === 'jeans') {
    return (
      <svg viewBox="0 0 69 69" aria-hidden="true">
        <rect width="69" height="69" rx="8" fill="#F7F3EF" />
        <path d="M23 15h23l3 39H39L34.5 32 30 54H20Z" fill="#405A78" />
        <path d="M23 15h23v6H23z" fill="#33485F" />
        <path d="M34.5 21v12" stroke="#AFC3D6" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M27 22c0 4 2.5 6.5 6 6.5M42 22c0 4-2.5 6.5-6 6.5" fill="none" stroke="#AFC3D6" strokeWidth="1.1" strokeLinecap="round" />
        <path d="M21 53h10M45 53H36" stroke="#AFC3D6" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 69 69" aria-hidden="true">
      <rect width="69" height="69" rx="8" fill="#F7F3EF" />
      <path d="M20 17l8-3 6.5 4 6.5-4 8 3 5 13-7 3-1 21H23l-1-21-7-3Z" fill="#96654F" />
      <path d="m28 18 6.5 7 6.5-7" fill="none" stroke="#D5C2B4" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M34.5 25v26" stroke="#D5C2B4" strokeWidth="1" strokeLinecap="round" />
      <circle cx="34.5" cy="33" r="1" fill="#E7D9CF" />
      <circle cx="34.5" cy="40" r="1" fill="#E7D9CF" />
      <circle cx="34.5" cy="47" r="1" fill="#E7D9CF" />
      <path d="m20 17-4 9 7 2.5 3-8z" fill="#865746" />
      <path d="m49 17 4 9-7 2.5-3-8z" fill="#865746" />
    </svg>
  );
}

function SocialIcon({ network }: { network: 'Instagram' | 'Facebook' | 'LinkedIn' }) {
  if (network === 'Instagram') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="3" y="3" width="14" height="14" rx="4" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="10" cy="10" r="3.4" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="14.2" cy="5.8" r="1" fill="currentColor" />
      </svg>
    );
  }

  if (network === 'Facebook') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M11.7 17v-5.1h1.8l.3-2h-2.1V8.6c0-.6.2-1 1-1H14V5.9c-.3 0-.9-.1-1.6-.1-1.6 0-2.7 1-2.7 2.8v1.3H8v2h1.7V17"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="14" height="14" rx="3" stroke="currentColor" strokeWidth="1.4" />
      <path d="M7 9v5M7 6.5v.1M10.2 14v-3.1c0-1.1.7-1.9 1.7-1.9s1.7.8 1.7 2V14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

interface FooterLinkItem {
  label: string;
  href?: string;
}

const FOOTER_PRIMARY: FooterLinkItem[] = [
  { label: 'Начало', href: '#/dashboard' },
  { label: 'AI Studio', href: '#/dashboard' },
  { label: 'Твоят стилист' },
  { label: 'Блог' },
  { label: 'Намаления' },
];

const FOOTER_SECONDARY: FooterLinkItem[] = [
  { label: 'Кои сме ние' },
  { label: 'Често задавани въпроси' },
  { label: 'Профил' },
  { label: 'Контакти' },
];

function BrandFooter() {
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState('');

  const handleSubscribe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNewsletterStatus('Демо режим: абонаментът не се запазва.');
  };

  const handleMissingLink = (label: string) => {
    setNotice(`„${label}“ е част от демото и предстои.`);
  };

  const renderLink = (item: FooterLinkItem) =>
    item.href ? (
      <li key={item.label}>
        <a
          className="ai-footer__nav-link"
          href={item.href}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          {item.label}
        </a>
      </li>
    ) : (
      <li key={item.label}>
        <button
          type="button"
          className="ai-footer__nav-link"
          onClick={() => handleMissingLink(item.label)}
        >
          {item.label}
        </button>
      </li>
    );

  return (
    <footer className="ai-footer" aria-label="Информация за Build your style">
      <div className="ai-footer__inner">
        <div className="ai-footer__brand">
          <div className="ai-footer__logo">
            <LogoMark />
            <div className="ai-footer__logo-text">
              <span className="logo-font-bebas">BUILD YOUR</span>
              <span className="logo-font-permanent">STYLE</span>
            </div>
          </div>
          <p className="ai-footer__tagline">
            AI студио за визия, персонализиран стилист и умно следене на намаления от любимите ти
            магазини.
          </p>
          <div className="ai-footer__social" aria-label="Социални мрежи">
            {(['Instagram', 'Facebook', 'LinkedIn'] as const).map((network) => (
              <button
                key={network}
                type="button"
                className="ai-footer__social-button"
                aria-label={`${network} (демо)`}
                onClick={() =>
                  setNotice(`${network} профилът още не е свързан в демото.`)
                }
              >
                <SocialIcon network={network} />
              </button>
            ))}
          </div>
        </div>

        <nav className="ai-footer__nav" aria-label="Основна навигация във футъра">
          <ul>{FOOTER_PRIMARY.map(renderLink)}</ul>
        </nav>

        <nav className="ai-footer__nav" aria-label="Полезни връзки">
          <ul>{FOOTER_SECONDARY.map(renderLink)}</ul>
        </nav>

        <div className="ai-footer__newsletter">
          <p className="ai-footer__newsletter-title">
            Получавай седмични топ намаления и съвети за стил
          </p>
          <form className="ai-footer__form" onSubmit={handleSubscribe}>
            <label className="sr-only" htmlFor="ai-footer-email">
              Имейл адрес
            </label>
            <input
              id="ai-footer-email"
              className="ai-footer__input"
              type="email"
              autoComplete="email"
              required
              placeholder="въведете имейл..."
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <button type="submit" className="ai-footer__subscribe">
              Абонирай се
            </button>
          </form>
          <p className="ai-footer__note">Без спам. Можеш да се отпишеш по всяко време.</p>
          {newsletterStatus && (
            <p className="ai-footer__status" role="status">
              {newsletterStatus}
            </p>
          )}
        </div>
      </div>

      <div className="ai-footer__bottom">
        <p>© 2026 Build your style. Всички права запазени.</p>
        <div className="ai-footer__legal">
          <button type="button" onClick={() => setNotice('Правните страници са част от демото и предстоят.')}>
            Общи условия
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setNotice('Политиката за поверителност предстои.')}>
            Политика за поверителност
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setNotice('Страницата за бисквитки предстои.')}>
            Бисквитки
          </button>
        </div>
      </div>
      {notice && (
        <p className="ai-footer__notice" role="status">
          {notice}
        </p>
      )}
    </footer>
  );
}

export const Dashboard = ({ title }: DashboardProps) => {
  const [rotation, setRotation] = useState(18);
  const [zoom, setZoom] = useState(1);
  const [showAfter, setShowAfter] = useState(false);
  const [wornGarments, setWornGarments] = useState<GarmentId[]>([]);
  const [measurements, setMeasurements] = useState<AvatarMeasurements>(DEFAULT_MEASUREMENTS);
  const [measurementDraft, setMeasurementDraft] = useState<AvatarMeasurements>(DEFAULT_MEASUREMENTS);
  const [items, setItems] = useState<WardrobeItem[]>(DEMO_WARDROBE);
  const [filter, setFilter] = useState<WardrobeFilter>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [removedItems, setRemovedItems] = useState<string[]>([]);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [status, setStatus] = useState('');
  const [addDraft, setAddDraft] = useState({
    name: '',
    size: '',
    store: '',
    category: 'upper' as GarmentCategory,
  });
  const [addPhoto, setAddPhoto] = useState<{ url: string; name: string } | null>(null);
  const [addError, setAddError] = useState('');

  const dialogRef = useRef<HTMLDialogElement>(null);
  const wardrobeRef = useRef<HTMLElement>(null);
  const addPhotoInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const uploadCounter = useRef(0);

  // Object URLs live for the session and are released when the page unmounts.
  useEffect(() => {
    const objectUrls = objectUrlsRef.current;
    return () => {
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const activeItems = items.filter((item) => !removedItems.includes(item.id));
  const removedWardrobe = items.filter((item) => removedItems.includes(item.id));
  const wardrobeItems = activeItems;
  const isWorn = (item: WardrobeItem) =>
    item.garmentId !== undefined && wornGarments.includes(item.garmentId);

  const visibleItems =
    filter === 'removed'
      ? removedWardrobe
      : activeItems.filter((item) => {
          if (filter === 'all') return true;
          return filter === 'worn' ? isWorn(item) : !isWorn(item);
        });

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (dialog && !element.open) element.showModal();
    if (!dialog && element.open) element.close();
  }, [dialog]);

  useEffect(() => {
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [dialog]);

  useEffect(() => {
    if (!filterOpen && !openMenu) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFilterOpen(false);
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filterOpen, openMenu]);

  const jumpToMeasurements = () => {
    const element = document.getElementById('ai-measurements');
    if (!element) return;
    element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const applyMeasurements = () => {
    if (!areMeasurementsValid(measurementDraft)) {
      setStatus('Размерите са извън допустимите граници.');
      return;
    }
    setMeasurements({ ...measurementDraft });
    setStatus('Размерите са приложени към 3D манекена.');
  };

  const resetMeasurements = () => {
    setMeasurementDraft({ ...DEFAULT_MEASUREMENTS });
    setMeasurements({ ...DEFAULT_MEASUREMENTS });
    setStatus('Размерите са върнати към стандартните стойности.');
  };

  const applyPhotoMeasurements = (next: AvatarMeasurements) => {
    setMeasurements({ ...next });
    setMeasurementDraft({ ...next });
    setStatus('Приблизителните мерки от снимката са приложени към манекена.');
  };

  const updateMeasurement = (key: MeasurementKey, rawValue: string) => {
    const value = rawValue === '' ? 0 : Number(rawValue);
    if (!Number.isFinite(value)) return;
    setMeasurementDraft((previous) => ({ ...previous, [key]: value }));
  };

  const startNewLook = () => {
    setRotation(18);
    setZoom(1);
    setWornGarments([]);
    setShowAfter(false);
    setFilter('all');
    setFilterOpen(false);
    setOpenMenu(null);
    setDialog(null);
    setStatus('Нова визия: манекенът е в изходно положение.');
  };

  const showAfterView = () => {
    setShowAfter(true);
    setWornGarments((previous) => {
      if (previous.length > 0) return previous;
      const available = activeItems
        .map((item) => item.garmentId)
        .filter((id): id is GarmentId => id !== undefined);
      return (['jacket', 'jeans'] as GarmentId[]).filter((id) => available.includes(id));
    });
  };

  const changeZoom = (delta: number) => {
    setZoom((previous) => Math.min(1.4, Math.max(0.8, Math.round((previous + delta) * 10) / 10)));
  };

  const toggleGarment = (item: WardrobeItem) => {
    setOpenMenu(null);
    if (!item.garmentId) {
      setStatus('Тази дреха е само снимка. 3D моделът и автоматичното обличане предстоят.');
      return;
    }
    const garmentId = item.garmentId;
    const currentlyWorn = wornGarments.includes(garmentId);
    setWornGarments((previous) => {
      if (previous.includes(garmentId)) {
        return previous.filter((id) => id !== garmentId);
      }
      const withoutConflicts = UPPER_GARMENTS.includes(garmentId)
        ? previous.filter((id) => !UPPER_GARMENTS.includes(id))
        : previous;
      return [...withoutConflicts, garmentId];
    });
    setShowAfter(true);
    setStatus(
      currentlyWorn ? `Свалихте „${item.name}“.` : `Облякохте „${item.name}“.`
    );
  };

  const removeItem = (item: WardrobeItem) => {
    setRemovedItems((previous) =>
      previous.includes(item.id) ? previous : [...previous, item.id]
    );
    if (item.garmentId) {
      setWornGarments((previous) => previous.filter((id) => id !== item.garmentId));
    }
    setOpenMenu(null);
    setStatus(`Премахнахте „${item.name}“ от гардероба. Може да я върнете от „Премахнати“.`);
  };

  const restoreItem = (item: WardrobeItem) => {
    setRemovedItems((previous) => previous.filter((id) => id !== item.id));
    setStatus(`Върнахте „${item.name}“ в гардероба.`);
  };

  const restoreItems = () => {
    setRemovedItems([]);
    setFilter('all');
    setDialog(null);
    setStatus('Всички премахнати дрехи са върнати в гардероба.');
  };

  const openAddDialog = () => {
    setAddDraft({ name: '', size: '', store: '', category: 'upper' });
    setAddPhoto(null);
    setAddError('');
    setDialog('add');
  };

  const handleAddPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAddError('Изберете файл със снимка (JPEG, PNG или WebP).');
      return;
    }
    if (file.size > MAX_GARMENT_PHOTO_BYTES) {
      setAddError('Снимката е по-голяма от 10 MB.');
      return;
    }
    if (addPhoto) URL.revokeObjectURL(addPhoto.url);
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.push(url);
    setAddPhoto({ url, name: file.name });
    setAddError('');
  };

  const addWardrobeItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = addDraft.name.trim();
    if (!name) {
      setAddError('Въведете име на дрехата.');
      return;
    }
    uploadCounter.current += 1;
    const item: WardrobeItem = {
      id: `upload-${uploadCounter.current}`,
      name,
      size: addDraft.size.trim() || '—',
      store: addDraft.store.trim() || '—',
      category: addDraft.category,
      source: 'upload',
      photoUrl: addPhoto?.url,
    };
    setItems((previous) => [...previous, item]);
    setFilter('all');
    setDialog(null);
    setStatus(
      `Добавихте „${name}“ в гардероба. За качените дрехи няма 3D модел или автоматично обличане.`
    );
  };

  const jumpToWardrobe = () => {
    const element = wardrobeRef.current;
    if (!element) return;
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element.focus({ preventScroll: true });
  };

  const filterLabel = FILTER_OPTIONS.find((option) => option.value === filter)?.label ?? 'Всички';

  return (
    <div className="ai-page">
      <h1 className="sr-only">{title} — AI Studio Workspace</h1>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>

      <section className="ai-workspace" aria-label="AI Studio работно пространство">
        <div className="ai-toolbar">
          <div className="ai-toolbar__group ai-toolbar__group--left">
            <span className="ai-toolbar__brand">AI Studio Workspace</span>
            <button type="button" className="ai-toolbar__tab" onClick={jumpToMeasurements}>
              Моите размери
            </button>
            <button type="button" className="ai-toolbar__tab" onClick={startNewLook}>
              Нова визия
            </button>
          </div>
          <div className="ai-toolbar__group ai-toolbar__group--right">
            <button
              type="button"
              className="ai-toolbar__help"
              onClick={() => setDialog('tips')}
            >
              <IconInfo />
              <span>Как да се снимам?</span>
            </button>
            <span className="ai-toolbar__meta" title="Демо баланс; кредитите не се изразходват">
              5 кредита
            </span>
            <button
              type="button"
              className="ai-toolbar__wardrobe-link"
              onClick={jumpToWardrobe}
              aria-controls="ai-wardrobe"
            >
              Гардероб ({wardrobeItems.length})
            </button>
          </div>
        </div>

        <div className="ai-workspace__grid">
          <section className="ai-card ai-card--viewer" aria-label="3D преглед на манекена">
            <div className="ai-viewer-screen">
              <MannequinViewer
                rotation={rotation}
                zoom={zoom}
                showAfter={showAfter}
                wornGarments={wornGarments}
                measurements={measurements}
                onRotationChange={setRotation}
              />

              <div className="ai-viewer-switch" role="group" aria-label="Преди и след">
                <button
                  type="button"
                  className={`ai-viewer-switch__button${!showAfter ? ' is-active' : ''}`}
                  aria-pressed={!showAfter}
                  onClick={() => setShowAfter(false)}
                >
                  Преди
                </button>
                <button
                  type="button"
                  className={`ai-viewer-switch__button${showAfter ? ' is-active' : ''}`}
                  aria-pressed={showAfter}
                  onClick={showAfterView}
                >
                  След
                </button>
              </div>

              <div className="ai-viewer-zoom" role="group" aria-label="Мащабиране">
                <button
                  type="button"
                  className="ai-viewer-zoom__button"
                  onClick={() => changeZoom(0.1)}
                  disabled={zoom >= 1.4}
                  aria-label="Приближи манекена"
                  title="Приближи"
                >
                  <IconZoomIn />
                </button>
                <button
                  type="button"
                  className="ai-viewer-zoom__button"
                  onClick={() => changeZoom(-0.1)}
                  disabled={zoom <= 0.8}
                  aria-label="Отдалечи манекена"
                  title="Отдалечи"
                >
                  <IconZoomOut />
                </button>
              </div>
            </div>

            <div className="ai-viewer-tools">
              <span className="ai-slider-dot" aria-hidden="true" />
              <div className="ai-slider-rail">
                <input
                  id="ai-rotation"
                  className="ai-rotation-range"
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={rotation}
                  onChange={(event) => setRotation(Number(event.target.value))}
                  aria-label="Завъртане на манекена"
                  aria-valuetext={`${rotation} градуса`}
                />
              </div>
              <span className="ai-slider-dot" aria-hidden="true" />
            </div>
          </section>

          <aside
            id="ai-wardrobe"
            className="ai-wardrobe"
            ref={wardrobeRef}
            tabIndex={-1}
            aria-label="Гардероб"
          >
            <div className="ai-wardrobe__head">
              <div className="ai-filter">
                <button
                  type="button"
                  className="ai-filter__trigger"
                  aria-expanded={filterOpen}
                  aria-label={`Филтри: ${filterLabel}`}
                  onClick={() => {
                    setOpenMenu(null);
                    setFilterOpen((open) => !open);
                  }}
                >
                  <IconFilter />
                  <span>Филтри</span>
                </button>
                {filterOpen && (
                  <>
                    <button
                      type="button"
                      className="ai-popover-backdrop"
                      tabIndex={-1}
                      aria-hidden="true"
                      onClick={() => setFilterOpen(false)}
                    />
                    <div className="ai-filter__menu" role="group" aria-label="Филтър на гардероба">
                      {FILTER_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={`ai-filter__option${filter === option.value ? ' is-active' : ''}`}
                          aria-pressed={filter === option.value}
                          onClick={() => {
                            setFilter(option.value);
                            setFilterOpen(false);
                          }}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <ul className="ai-wardrobe__list">
              {visibleItems.map((item) => {
                const worn = isWorn(item);
                const removed = removedItems.includes(item.id);
                const categoryLabel =
                  CATEGORY_OPTIONS.find((option) => option.value === item.category)?.label ??
                  'Друго';
                return (
                  <li
                    key={item.id}
                    className={`ai-wardrobe__item${worn ? ' ai-wardrobe__item--worn' : ''}${removed ? ' ai-wardrobe__item--removed' : ''}`}
                  >
                    <div className="ai-wardrobe__thumb">
                      {item.photoUrl ? (
                        <img src={item.photoUrl} alt="" className="ai-wardrobe__photo" />
                      ) : item.garmentId ? (
                        <GarmentThumbnail id={item.garmentId} />
                      ) : (
                        <span className="ai-wardrobe__thumb-placeholder" aria-hidden="true">
                          Фото
                        </span>
                      )}
                    </div>
                    <p className="ai-wardrobe__name">{item.name}</p>
                    <p className="ai-wardrobe__meta">
                      Размер: {item.size} · {categoryLabel}
                    </p>
                    <div className="ai-wardrobe__store">
                      {item.source === 'demo' ? (
                        <>
                          <span className="ai-wardrobe__store-name">Магазин: {item.store}</span>
                          <span className="ai-wardrobe__store-link" aria-hidden="true">
                            <IconLink />
                          </span>
                        </>
                      ) : (
                        <span className="ai-wardrobe__source">Само снимка · 3D моделът предстои</span>
                      )}
                    </div>

                    {!removed && (
                      <button
                        type="button"
                        className="ai-wardrobe__menu"
                        aria-label={`Опции за ${item.name}`}
                        aria-expanded={openMenu === item.id}
                        onClick={() => {
                          setFilterOpen(false);
                          setOpenMenu((current) => (current === item.id ? null : item.id));
                        }}
                      >
                        <IconMenu />
                      </button>
                    )}

                    {removed ? (
                      <button
                        type="button"
                        className="ai-wardrobe__wear"
                        onClick={() => restoreItem(item)}
                      >
                        Върни
                      </button>
                    ) : item.garmentId ? (
                      <button
                        type="button"
                        className={`ai-wardrobe__wear${worn ? ' is-worn' : ''}`}
                        aria-pressed={worn}
                        aria-label={`${item.name}: ${worn ? 'свали' : 'облечи'}`}
                        onClick={() => toggleGarment(item)}
                      >
                        {worn ? 'Свали' : 'Облечи'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ai-wardrobe__wear is-unavailable"
                        onClick={() => toggleGarment(item)}
                        title="Качените дрехи нямат 3D модел; автоматичното обличане предстои."
                      >
                        Без 3D
                      </button>
                    )}

                    {openMenu === item.id && !removed && (
                      <>
                        <button
                          type="button"
                          className="ai-popover-backdrop"
                          tabIndex={-1}
                          aria-hidden="true"
                          onClick={() => setOpenMenu(null)}
                        />
                        <div
                          className="ai-wardrobe__menu-panel"
                          role="group"
                          aria-label={`Опции за ${item.name}`}
                        >
                          {item.garmentId && (
                            <button
                              type="button"
                              className="ai-wardrobe__menu-action"
                              onClick={() => toggleGarment(item)}
                            >
                              {worn ? 'Свали' : 'Облечи'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="ai-wardrobe__menu-action is-danger"
                            onClick={() => removeItem(item)}
                          >
                            Премахни от гардероба
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>

            {visibleItems.length === 0 && (
              <div className="ai-wardrobe__empty">
                <p>
                  {filter === 'removed'
                    ? 'Няма премахнати дрехи.'
                    : wardrobeItems.length === 0
                      ? 'Гардеробът е празен.'
                      : 'Няма дрехи по този филтър.'}
                </p>
                <button
                  type="button"
                  className="ai-wardrobe__empty-action"
                  onClick={() => {
                    if (filter === 'all' && wardrobeItems.length === 0) {
                      openAddDialog();
                    } else {
                      setFilter('all');
                    }
                  }}
                >
                  {filter === 'all' && wardrobeItems.length === 0
                    ? 'Добави дреха'
                    : 'Покажи всички'}
                </button>
              </div>
            )}

            {removedWardrobe.length > 0 && filter !== 'removed' && (
              <button
                type="button"
                className="ai-wardrobe__restore-all"
                onClick={restoreItems}
              >
                Върни всички премахнати ({removedWardrobe.length})
              </button>
            )}

            <button
              type="button"
              className="ai-wardrobe__add"
              onClick={openAddDialog}
            >
              Добави дреха от снимка
            </button>
          </aside>
        </div>
      </section>

      <MeasurementPanel
        draft={measurementDraft}
        applied={measurements}
        onDraftChange={updateMeasurement}
        onApply={applyMeasurements}
        onReset={resetMeasurements}
      />

      <PhotoToMannequin
        measurements={measurements}
        onApplyMeasurements={applyPhotoMeasurements}
      />

      <BrandFooter />


      <dialog
        ref={dialogRef}
        className="ai-dialog"
        aria-labelledby="ai-dialog-title"
        onCancel={(event) => {
          event.preventDefault();
          setDialog(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setDialog(null);
        }}
        onClose={() => setDialog(null)}
      >
        {dialog && (
          <>
            <button
              type="button"
              className="ai-dialog__close"
              aria-label="Затвори"
              onClick={() => setDialog(null)}
            >
              ×
            </button>

            {dialog === 'tips' && (
              <div>
                <h2 id="ai-dialog-title" className="ai-dialog__title">
                  Как да се снимам?
                </h2>
                <p className="ai-dialog__text">
                  За полезен резултат от снимка към манекен е нужна една ясна фронтална
                  снимка. Пълна 3D реконструкция от една снимка не се поддържа.
                </p>
                <ul className="ai-tips">
                  <li>Застанете фронтално, с цялото тяло в кадър.</li>
                  <li>Използвайте равномерна светлина и неутрален фон.</li>
                  <li>Плътно прилепнал силует показва пропорциите по-ясно.</li>
                  <li>Дръжте телефона вертикално, на нивото на гърдите.</li>
                  <li>Без чанти, други хора или силно разкроени дрехи.</li>
                </ul>
                <div className="ai-dialog__actions">
                  <button
                    type="button"
                    className="ai-btn ai-btn--primary"
                    onClick={() => setDialog(null)}
                  >
                    Разбрах
                  </button>
                </div>
              </div>
            )}

            {dialog === 'add' && (
              <form onSubmit={addWardrobeItem} noValidate>
                <h2 id="ai-dialog-title" className="ai-dialog__title">
                  Добави дреха
                </h2>
                <p className="ai-dialog__text">
                  Добавете артикул със снимка и основни данни. Качените дрехи се пазят
                  само в тази сесия и нямат 3D модел — автоматичното обличане и
                  сегментацията предстоят.
                </p>

                <div className="ai-add-photo">
                  <div className="ai-add-photo__preview">
                    {addPhoto ? (
                      <img src={addPhoto.url} alt="Преглед на дрехата" />
                    ) : (
                      <span className="ai-add-photo__placeholder">Без снимка</span>
                    )}
                  </div>
                  <div className="ai-add-photo__actions">
                    <input
                      ref={addPhotoInputRef}
                      id="ai-garment-photo"
                      className="sr-only"
                      type="file"
                      accept="image/*"
                      onChange={handleAddPhoto}
                    />
                    <button
                      type="button"
                      className="ai-btn ai-btn--secondary"
                      onClick={() => addPhotoInputRef.current?.click()}
                    >
                      {addPhoto ? 'Смени снимката' : 'Избери снимка'}
                    </button>
                    {addPhoto && (
                      <button
                        type="button"
                        className="ai-add-photo__remove"
                        onClick={() => {
                          URL.revokeObjectURL(addPhoto.url);
                          setAddPhoto(null);
                        }}
                      >
                        Премахни снимката
                      </button>
                    )}
                    <p className="ai-add-photo__hint">
                      {addPhoto ? addPhoto.name : 'JPEG, PNG или WebP · до 10 MB'}
                    </p>
                  </div>
                </div>

                <div className="ai-dialog__grid ai-dialog__grid--two">
                  <label className="ai-field">
                    <span className="ai-field__label">Име на дрехата</span>
                    <input
                      className="ai-field__input"
                      type="text"
                      required
                      value={addDraft.name}
                      onChange={(event) =>
                        setAddDraft((previous) => ({ ...previous, name: event.target.value }))
                      }
                      placeholder="Напр. Лятна риза"
                    />
                  </label>
                  <label className="ai-field">
                    <span className="ai-field__label">Размер</span>
                    <input
                      className="ai-field__input"
                      type="text"
                      value={addDraft.size}
                      onChange={(event) =>
                        setAddDraft((previous) => ({ ...previous, size: event.target.value }))
                      }
                      placeholder="S / M / 38"
                    />
                  </label>
                  <label className="ai-field">
                    <span className="ai-field__label">Магазин</span>
                    <input
                      className="ai-field__input"
                      type="text"
                      value={addDraft.store}
                      onChange={(event) =>
                        setAddDraft((previous) => ({ ...previous, store: event.target.value }))
                      }
                      placeholder="Незадължително"
                    />
                  </label>
                  <label className="ai-field">
                    <span className="ai-field__label">Категория</span>
                    <select
                      className="ai-field__input"
                      value={addDraft.category}
                      onChange={(event) =>
                        setAddDraft((previous) => ({
                          ...previous,
                          category: event.target.value as GarmentCategory,
                        }))
                      }
                    >
                      {CATEGORY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {addError && (
                  <p className="ai-dialog__error" role="alert">
                    {addError}
                  </p>
                )}

                <div className="ai-dialog__actions">
                  <button
                    type="button"
                    className="ai-btn ai-btn--secondary"
                    onClick={() => setDialog(null)}
                  >
                    Отказ
                  </button>
                  <button type="submit" className="ai-btn ai-btn--primary">
                    Добави в гардероба
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </dialog>
    </div>
  );
};

import { Platform, Share } from 'react-native';
import type { SharedRecipe } from './api';

export function getRecipeShareUrl(code: string): string {
  const cleanCode = code.trim().toUpperCase();
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/r/${cleanCode}`;
  }
  const baseWebUrl = (process.env.EXPO_PUBLIC_WEB_URL ?? '').replace(/\/$/, '');
  if (baseWebUrl) {
    return `${baseWebUrl}/r/${cleanCode}`;
  }
  return `brote://r/${cleanCode}`;
}

export function formatRecipeShareText(
  recipe: SharedRecipe,
  options?: { includeUrl?: boolean }
): string {
  const url = getRecipeShareUrl(recipe.code);
  const metaParts = [
    recipe.cropType,
    recipe.location,
    recipe.areaValue ? `${recipe.areaValue} ${recipe.areaUnit ?? 'ha'}` : null,
  ].filter(Boolean);

  const count = recipe.items.length;
  const tanksLabel = `${recipe.tanksCount} ${recipe.tanksCount === 1 ? 'tanque' : 'tanques'} de ${recipe.tankCapacityLiters} L`;
  const summaryLine = `${count} ${count === 1 ? 'producto' : 'productos'} · ${tanksLabel}`;

  const lines = [
    'Te comparto una lista de insumos en Brote 🌿',
    recipe.title,
    metaParts.length > 0 ? metaParts.join(' · ') : null,
    summaryLine,
    '',
    'Abre el enlace para ver las dosis, cuántos envases necesitas y ajustar los tanques:',
  ].filter((line): line is string => line !== null);

  const body = lines.join('\n');
  return options?.includeUrl === false ? body : `${body}\n${url}`;
}

function tryLegacyCopy(text: string): boolean {
  try {
    if (typeof document === 'undefined' || !document.body) return false;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function shareRecipeLink(
  recipe: SharedRecipe
): Promise<'shared' | 'copied' | 'cancelled'> {
  const url = getRecipeShareUrl(recipe.code);

  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav && typeof nav.share === 'function') {
      try {
        // includeUrl: false evita que WhatsApp duplique el enlace cuando se pasa `url` aparte
        await nav.share({
          title: recipe.title,
          text: formatRecipeShareText(recipe, { includeUrl: false }),
          url,
        });
        return 'shared';
      } catch (err) {
        const errName =
          typeof err === 'object' && err !== null && 'name' in err
            ? String((err as { name?: string }).name)
            : '';
        // Si el usuario cerró la hoja de compartir, no intentar tocar el portapapeles sin foco
        if (errName === 'AbortError') {
          return 'cancelled';
        }
      }
    }

    const fullText = formatRecipeShareText(recipe, { includeUrl: true });
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      try {
        await nav.clipboard.writeText(fullText);
        return 'copied';
      } catch {
        // Fallback silencioso si el documento perdió foco en Android Chrome
      }
    }
    return tryLegacyCopy(fullText) ? 'copied' : 'cancelled';
  }

  try {
    const res = await Share.share({
      title: recipe.title,
      message: formatRecipeShareText(recipe, { includeUrl: true }),
      url,
    });
    if (res.action === Share.dismissedAction) return 'cancelled';
    return 'shared';
  } catch {
    return 'cancelled';
  }
}

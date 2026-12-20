import { Platform, Share } from 'react-native';
import type { SharedRecipe } from './api';
import { calculateTankProductCuadre, formatMoney } from './cuadre';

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

export function formatRecipeShareText(recipe: SharedRecipe): string {
  const url = getRecipeShareUrl(recipe.code);
  const metaParts = [
    recipe.cropType,
    recipe.location,
    recipe.areaValue ? `${recipe.areaValue} ${recipe.areaUnit ?? 'ha'}` : null,
  ].filter(Boolean);

  let total = 0;
  const lines = recipe.items.map((item) => {
    try {
      const calc = calculateTankProductCuadre({
        inputMode: 'per_tank',
        tanksCount: recipe.tanksCount,
        variantSize: item.variantSize,
        unitPrice: item.unitPrice,
        dosePerTank: item.dosePerTank,
      });
      total += Number(calc.totalCost);
      return `• ${item.productName}: ${item.dosePerTank} ${item.unitType}/tanque (${calc.totalQuantity} ${item.unitType} total)`;
    } catch {
      return `• ${item.productName}: ${item.dosePerTank} ${item.unitType}/tanque`;
    }
  });

  const header = [
    `Lista de insumos Brote — ${recipe.title}`,
    metaParts.length > 0 ? metaParts.join(' · ') : null,
    `Base: ${recipe.tanksCount} ${recipe.tanksCount === 1 ? 'tanque' : 'tanques'} de ${recipe.tankCapacityLiters} L`,
  ]
    .filter(Boolean)
    .join('\n');

  const body = lines.join('\n');
  const totalLine = total > 0 ? `\nEstimado total: ${formatMoney(total)}` : '';
  const footer = `\n\nAjusta los tanques o restablece la mezcla original aquí:\n${url}`;

  return `${header}\n\n${body}${totalLine}${footer}`;
}

export async function shareRecipeLink(recipe: SharedRecipe): Promise<'shared' | 'copied'> {
  const message = formatRecipeShareText(recipe);
  const url = getRecipeShareUrl(recipe.code);

  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav && typeof nav.share === 'function') {
      try {
        await nav.share({
          title: recipe.title,
          text: message,
          url,
        });
        return 'shared';
      } catch {
        // Fallback to clipboard copy if user cancels or share fails
      }
    }
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      await nav.clipboard.writeText(message);
      return 'copied';
    }
    return 'copied';
  }

  await Share.share({
    title: recipe.title,
    message,
    url,
  });
  return 'shared';
}

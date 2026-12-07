import type { FinishingType, LocationCategory, OrientationType } from '../types';

export function computeTopDealCodePreview(params: {
  locationCategory: LocationCategory;
  unitType: string;
  finishing: FinishingType;
  orientation: OrientationType;
  sequenceNumber: number;
}): { code: string; baseFormula: string } {
  const isFinished = params.finishing === 'متشطب';
  const isBack = params.orientation === 'خلفي';
  const type = params.unitType;

  let prefix = '';
  let baseBlock = 100000;

  if (type === 'فيلا مستقلة' || type === 'تاون هاوس') {
    prefix = isFinished ? 'VF' : 'V';
    baseBlock = 100000;
  } else if (type === 'عمارة كاملة') {
    prefix = 'P';
    baseBlock = 100000;
  } else if (type === 'أرض') {
    prefix = 'G';
    baseBlock = 100000;
  } else if (type === 'تجاري') {
    prefix = isFinished ? 'COF' : 'CO';
    baseBlock = 100000;
  } else if (params.locationCategory === 'إسكان') {
    prefix = isFinished ? 'FH' : 'H';
    baseBlock = 100000;
  } else if (type === 'دوبلكس') {
    if (params.locationCategory === 'كمبوند') {
      prefix = isFinished ? 'FDK' : 'DK';
      baseBlock = 400000;
    } else if (params.locationCategory === 'أحياء') {
      prefix = isFinished ? 'DFA' : 'DA';
      baseBlock = isBack ? 600000 : 500000;
    } else {
      prefix = isFinished ? 'DF' : 'D';
      baseBlock = isBack ? 800000 : 700000;
    }
  } else if (params.locationCategory === 'كمبوند') {
    prefix = isFinished ? 'KF' : 'K';
    baseBlock = 300000;
  } else if (params.locationCategory === 'أحياء') {
    prefix = isFinished ? 'FA' : 'A';
    baseBlock = isBack ? 200000 : 100000;
  } else {
    prefix = isFinished ? 'F' : '';
    baseBlock = isBack ? 200000 : 100000;
  }

  return {
    code: `${prefix}${baseBlock + params.sequenceNumber}`,
    baseFormula: `${prefix}${baseBlock}`,
  };
}

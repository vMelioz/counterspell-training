import { ROUND_LIVES, TIME_BEFORE_ULT_SECONDS } from './config'

// ustawienia zmieniane komendami; startowe wartości z config.ts
export const settings = {
  lives: ROUND_LIVES,
  ultLevel: 3, // 0 = tylko odblokowany, 3 = max
  ultDelay: TIME_BEFORE_ULT_SECONDS,
}

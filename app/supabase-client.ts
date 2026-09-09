// 레거시 롤백 경로입니다. 현재 공개 대시보드 런타임에서는 Supabase를 사용하지 않습니다.
// 원본 복구가 필요할 때만 별도 브랜치/백업에서 이 파일을 복원합니다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
// Compatibility name only: this is a browser-local adapter, not Supabase.
export {localData as supabase} from './offline-data';

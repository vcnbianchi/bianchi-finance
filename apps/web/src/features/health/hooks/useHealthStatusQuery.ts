import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../../shared/api/index.js';
import { fetchHealthStatus } from '../api/healthApi.js';

export function useHealthStatusQuery() {
  return useQuery({
    queryKey: queryKeys.health.status(),
    queryFn: ({ signal }) => fetchHealthStatus(signal),
    staleTime: 0,
    retry: 0,
  });
}

'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Activity, CheckCircle2, AlertCircle, RefreshCw, Mail, MessageSquare, Tag } from 'lucide-react';
import { DashboardLayout } from '@/components/dashboard/dashboard-layout';
import { useAuth } from '@/components/auth-context';
import type { AutomationLog } from '@/lib/automations/rules-schema';

export default function MonitorPage() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [channelFilter, setChannelFilter] = useState<'all' | 'email' | 'whatsapp' | 'tag'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'failed'>('all');

  const fetchLogs = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/automations/logs?limit=100', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setLogs(json.data);
      }
    } catch (e) {
      console.error('Error cargando logs de automatizaciones', e);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      fetchLogs();
    }
  }, [user, fetchLogs]);

  const filteredLogs = logs.filter((log) => {
    if (channelFilter !== 'all' && log.channel !== channelFilter) return false;
    if (statusFilter !== 'all' && log.status !== statusFilter) return false;
    return true;
  });

  const formatTimestamp = (ts: number) => {
    try {
      return new Date(ts).toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <DashboardLayout>
      <div className="container py-8 max-w-5xl space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-headline font-bold tracking-tight">Monitor de Automatizaciones</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Historial real de correos, mensajes WhatsApp y tags ejecutados por tus reglas.
            </p>
          </div>
          <Button variant="outline" size="sm" className="gap-2 self-start sm:self-auto" onClick={fetchLogs} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
        </div>

        <Card className="border border-border bg-card">
          <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-primary" />
                <CardTitle>Ejecuciones Recientes</CardTitle>
              </div>
              <CardDescription>Registros persistidos en tiempo real ({filteredLogs.length} mostrados).</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              {(['all', 'email', 'whatsapp', 'tag'] as const).map((ch) => (
                <Button
                  key={ch}
                  type="button"
                  size="sm"
                  variant={channelFilter === ch ? 'default' : 'outline'}
                  className="h-8 text-xs capitalize"
                  onClick={() => setChannelFilter(ch)}
                >
                  {ch === 'all' ? 'Todos' : ch}
                </Button>
              ))}
              {(['all', 'success', 'failed'] as const).map((st) => (
                <Button
                  key={st}
                  type="button"
                  size="sm"
                  variant={statusFilter === st ? 'secondary' : 'ghost'}
                  className="h-8 text-xs"
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'all' ? 'Todos los estados' : st === 'success' ? 'Exitosos' : 'Fallidos'}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Cargando ejecuciones...</p>
            ) : filteredLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                Aún no hay ejecuciones registradas para este filtro.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id || `${log.ruleId}-${log.timestamp}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border bg-background"
                  >
                    <div className="flex items-start gap-3">
                      {log.status === 'success' ? (
                        <CheckCircle2 className="h-5 w-5 text-success shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-sm text-foreground">{log.summary}</p>
                          <Badge variant="outline" className="text-[10px] uppercase gap-1">
                            {log.channel === 'email' && <Mail className="h-3 w-3" />}
                            {log.channel === 'whatsapp' && <MessageSquare className="h-3 w-3" />}
                            {log.channel === 'tag' && <Tag className="h-3 w-3" />}
                            {log.channel}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Alumno: <span className="font-medium text-foreground/80">{log.studentName}</span>
                          {log.ruleName ? ` · Regla: ${log.ruleName}` : ''}
                        </p>
                        {log.error && (
                          <p className="text-xs text-destructive font-medium">{log.error}</p>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground sm:text-right tabular-nums shrink-0">
                      {formatTimestamp(log.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}

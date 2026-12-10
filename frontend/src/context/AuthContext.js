import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';

const AuthContext = createContext(null);

const API = axios.create({ baseURL: '/api' });

// Interceptor — adiciona token em todas as requisições
API.interceptors.request.use(config => {
  const token = localStorage.getItem('mutti_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Interceptor — trata token expirado
API.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('mutti_token');
      localStorage.removeItem('mutti_usuario');
      window.location.href = '/login';
    }
    // 423 = trava de ponto (acesso pelo computador): avisa o app p/ mostrar a tela de bloqueio.
    if (err.response?.status === 423 && err.response?.data?.ponto_bloqueado) {
      try { window.dispatchEvent(new CustomEvent('mutti-ponto-bloqueado', { detail: err.response.data.erro || 'Você precisa estar com o ponto aberto para acessar o sistema.' })); } catch { /* ignore */ }
    }
    return Promise.reject(err);
  }
);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [pontoBloqueio, setPontoBloqueio] = useState(null); // trava de ponto (HTTP 423) no acesso pelo PC

  useEffect(() => {
    const token = localStorage.getItem('mutti_token');
    const usuarioSalvo = localStorage.getItem('mutti_usuario');
    if (token && usuarioSalvo) {
      setUsuario(JSON.parse(usuarioSalvo));
      // Valida token no servidor E ATUALIZA o cargo (lido fresco do banco no /auth/me):
      // sem isto, uma mudança de cargo (ex.: virar Diretor Geral) só valia após logout+login,
      // porque o menu usava a cópia velha do localStorage. Agora persiste o usuário atualizado.
      API.get('/auth/me')
        .then(res => { setUsuario(res.data.usuario); try { localStorage.setItem('mutti_usuario', JSON.stringify(res.data.usuario)); } catch { /* ignore */ } })
        .catch(err => { if (err.response?.status === 423) setPontoBloqueio(err.response?.data?.erro || 'Você precisa estar com o ponto aberto para acessar o sistema.'); else logout(); })
        .finally(() => setCarregando(false));
    } else {
      setCarregando(false);
    }
  }, []);

  // Escuta o 423 (trava de ponto) vindo de qualquer requisição e mostra a tela de bloqueio.
  useEffect(() => {
    const h = e => setPontoBloqueio(e.detail || 'Você precisa estar com o ponto aberto para acessar o sistema.');
    window.addEventListener('mutti-ponto-bloqueado', h);
    return () => window.removeEventListener('mutti-ponto-bloqueado', h);
  }, []);
  // "Já bati o ponto, tentar de novo": revalida; se liberou, tira o bloqueio.
  const tentarPonto = () => API.get('/auth/me').then(res => { setPontoBloqueio(null); if (res.data?.usuario) setUsuario(res.data.usuario); }).catch(() => {});

  async function login(email, senha) {
    const res = await API.post('/auth/login', { email, senha });
    const { token, usuario } = res.data;
    localStorage.setItem('mutti_token', token);
    localStorage.setItem('mutti_usuario', JSON.stringify(usuario));
    setUsuario(usuario);
    return usuario;
  }

  async function trocarSenha(senhaAtual, novaSenha) {
    await API.post('/auth/trocar-senha', { senha_atual: senhaAtual, nova_senha: novaSenha });
    const novoUsuario = { ...usuario, senha_provisoria: false };
    setUsuario(novoUsuario);
    localStorage.setItem('mutti_usuario', JSON.stringify(novoUsuario));
  }

  function logout() {
    API.post('/auth/logout').catch(() => {});
    localStorage.removeItem('mutti_token');
    localStorage.removeItem('mutti_usuario');
    setUsuario(null);
  }

  return (
    <AuthContext.Provider value={{ usuario, login, logout, trocarSenha, carregando, API }}>
      {pontoBloqueio ? (
        <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: '#f1f5f4', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 420, width: '100%', boxShadow: '0 12px 40px rgba(0,0,0,.18)', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(100deg,#0E7C5A,#0b6e59)', color: '#fff', padding: '16px 20px' }}>
              <div style={{ fontSize: 12, opacity: .9 }}>Grupo Mutti</div>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{usuario?.nome || 'Acesso'}</div>
            </div>
            <div style={{ padding: '26px 22px', textAlign: 'center' }}>
              <div style={{ fontSize: 44, marginBottom: 6 }}>⏱️</div>
              <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 6 }}>Ponto fechado</div>
              <div style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.45, marginBottom: 14 }}>{pontoBloqueio}</div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 16 }}>Bata a entrada no Tangerino e tente de novo. Se saiu para o almoço, o acesso volta depois que registrar o retorno.</div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                <button onClick={tentarPonto} style={{ background: '#0E7C5A', color: '#fff', border: 'none', borderRadius: 12, padding: '12px 22px', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}>Tentar de novo</button>
                <button onClick={() => { setPontoBloqueio(null); logout(); window.location.href = '/login'; }} style={{ background: '#eef2f1', color: '#334155', border: 'none', borderRadius: 12, padding: '12px 18px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Sair</button>
              </div>
            </div>
          </div>
        </div>
      ) : children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export { API };

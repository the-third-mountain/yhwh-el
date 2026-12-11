// command: move-right
export default api => api.run(api.keyContext === 'files' ? 'location' : 'move-right');

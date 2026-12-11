<%
// Адрес выведен из эксплуатации. Консоль работает через API инструментов администратора.
Request.RespContentType = 'application/json';
Request.AddRespHeader('Cache-Control', 'no-store');
Request.AddRespHeader('X-Content-Type-Options', 'nosniff');
Request.SetRespStatus(410, '');
Response.Write(tools.object_to_text({
  success: false,
  code: 410,
  message: 'Откройте консоль в разделе «Управление системой».'
}, 'json'));
%>

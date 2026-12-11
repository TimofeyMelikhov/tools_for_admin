/**
 * Выполняет операцию консоли релизов и возвращает данные или ошибку для шаблона API.
 * Шаблон проверяет доступ до вызова библиотеки и передаёт параметры без HTTP-контекста.
 */
function runReleaseOperation(method, kind, targetCode, bodyText, userId) {
  var CONFIG = {
    RELEASES: {
      RELEASE_ROOT: 'x-local://wt/data/project_release_console',
      WEB_ROOT: 'x-local://wt/web',
      LIB_ROOT: 'x-local://wtv/libs',
      MAX_ARCHIVE_BASE64_CHARS: 34952536,
      MAX_FILES: 5000,
      MAX_TREE_DEPTH: 16,
      MAX_EXTRACTED_BYTES: 209715200,
      PROJECT_CODE_CHARS: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-',
      LIBRARY_CODE_CHARS: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_',
      RELEASE_RECORD_TYPE_CODE: 'project_release_record',
      MAX_REGISTRY_ROWS: 100,
      MAX_STORED_ARTIFACTS_PER_TARGET: 2,
      LOG_NAME: 'project_release_console'
    }
  };

  // ----------------------------------------------------------------------------
  // #region Пути, артефакты и регистрация библиотек
  // ----------------------------------------------------------------------------
  /** Преобразует значение в строку, подставляя пустую строку для отсутствующих значений. */
  function getString(value) {
    if (value == undefined || value == null) {
      return '';
    }
    return '' + value;
  }

  /** Читает поле записи релиза с учётом формата сохранённых данных. */
  function getRecordValue(record, fieldName, defaultValue) {
    var value;

    if (record == undefined || record == null) {
      return defaultValue;
    }
    try {
      return record.GetOptProperty(fieldName, defaultValue);
    } catch (error) {
    }
    try {
      value = record[fieldName];
      if (value != undefined && value != null) {
        return value;
      }
    } catch (error) {
    }
    return defaultValue;
  }

  /** Читает запись релиза, сохранённую как JSON. */
  function readStoredRecord(value) {
    var source = getString(value);

    if (source == '') {
      throw 'Пустые данные записи реестра.';
    }
    return tools.read_object(source);
  }

  /** Проверяет код проекта или библиотеки по набору допустимых символов. */
  function isSafeCode(value, allowedChars) {
    var code = getString(value);
    var codeLength = StrCharCount(code);
    var position;
    var symbol;

    if (codeLength < 1 || codeLength > 64) {
      return false;
    }

    for (position = 0; position < codeLength; position++) {
      symbol = StrCharRangePos(code, position, position + 1);
      if (StrContains(allowedChars, symbol) == false) {
        return false;
      }
    }

    return true;
  }

  /** Проверяет имя файла или папки без составляющих пути. */
  function isSafeLeafName(value) {
    var name = getString(value);

    if (name == '' || name == '.' || name == '..') {
      return false;
    }

    return StrContains(name, '/') == false &&
      StrContains(name, '\\') == false &&
      StrContains(name, ':') == false &&
      StrContains(name, '..') == false;
  }

  /** Формирует идентификатор выпуска внутри реестра релизов. */
  function createReleaseId() {
    return String(Random(100000000, 999999999)) + '_' + String(Random(100000000, 999999999));
  }

  /** Создаёт каталоги выпусков, истории, состояния и распаковки. */
  function prepareReleaseDirectories() {
    ObtainDirectory(CONFIG.RELEASES.RELEASE_ROOT, true);
    ObtainDirectory(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'archives'), true);
    ObtainDirectory(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'history'), true);
    ObtainDirectory(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'state'), true);
    ObtainDirectory(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'staging'), true);
  }

  /** Ищет карточку библиотеки и проверяет её привязку к файлу. */
  function findCodeLibraryRegistration(code, codeUrl) {
    var rows;
    var row;
    var registeredUrl;

    rows = tools.xquery(
      'for $elem in code_librarys where $elem/code = ' + XQueryLiteral(code) +
      " return $elem/Fields('id', 'code', 'code_url', 'is_std')"
    );
    if (ArrayCount(rows) > 1) {
      throw 'Найдено несколько карточек библиотеки с кодом ' + code + '.';
    }
    row = ArrayOptFirstElem(rows);
    if (row == undefined) {
      return {
        exists: false,
        id: '',
        action: 'created'
      };
    }
    if (getRecordValue(row, 'is_std', false) == true) {
      throw 'Стандартную библиотеку ' + code + ' нельзя обновлять через консоль.';
    }
    registeredUrl = getString(getRecordValue(row, 'code_url', ''));
    if (registeredUrl != codeUrl) {
      throw 'Карточка библиотеки ' + code + ' подключена к другому файлу: ' + registeredUrl + '.';
    }
    return {
      exists: true,
      id: getString(row.id),
      action: 'updated'
    };
  }

  /** Создаёт карточку библиотеки, привязанную к опубликованному файлу. */
  function createCodeLibraryRegistration(code, codeUrl) {
    var libraryDoc = tools.new_doc_by_name('code_library', false);
    var libraryTopElem;

    libraryDoc.BindToDb(DefaultDb);
    libraryTopElem = libraryDoc.TopElem;
    libraryTopElem.code = code;
    libraryTopElem.name = 'Библиотека ' + code;
    libraryTopElem.exec_code.code_type = 'js';
    libraryTopElem.exec_code.code_url = codeUrl;
    libraryDoc.Save();
    return getString(libraryDoc.DocID);
  }

  /** Формирует путь к сохранённому артефакту выпуска. */
  function getArchiveUrl(releaseId, suffix) {
    return UrlAppendPath(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'archives'), releaseId + suffix);
  }

  /** Определяет путь к исходному ZIP или JS по записи выпуска. */
  function getReleaseArchiveUrl(record) {
    var releaseId = getString(getRecordValue(record, 'release_id', ''));
    var kind = getString(getRecordValue(record, 'kind', ''));
    var libraryCode;

    if (isSafeReleaseId(releaseId) == false) {
      throw 'В реестре указан недопустимый идентификатор выпуска.';
    }
    if (kind == 'web_project') {
      return getArchiveUrl(releaseId, '.zip');
    }
    if (kind == 'library') {
      libraryCode = getString(getRecordValue(record, 'library_code', ''));
      if (isSafeCode(libraryCode, CONFIG.RELEASES.LIBRARY_CODE_CHARS) == false) {
        throw 'В реестре указано недопустимое имя библиотеки.';
      }
      return getArchiveUrl(releaseId, '_' + libraryCode + '.js');
    }
    throw 'В реестре указан неизвестный тип выпуска.';
  }

  /** Проверяет наличие и состояние сохранённого артефакта выпуска. */
  function getArtifactStatus(record) {
    var storedStatus = getString(getRecordValue(record, 'artifact_status', ''));

    if (getString(getRecordValue(record, 'entry_type', '')) != 'release') {
      return 'not_applicable';
    }
    if (storedStatus == 'deleted') {
      return 'deleted';
    }
    try {
      if (tools.file_url_exists(getReleaseArchiveUrl(record)) == true) {
        return 'available';
      }
    } catch (error) {
    }
    return 'deleted';
  }

  /** Проверяет доступность артефакта для отката. */
  function isReleaseArtifactAvailable(record) {
    return getArtifactStatus(record) == 'available';
  }

  /** Формирует путь к временному каталогу распаковки. */
  function getStagingUrl(releaseId) {
    return UrlAppendPath(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'staging'), releaseId);
  }

  // #endregion
  // ----------------------------------------------------------------------------

  // ----------------------------------------------------------------------------
  // #region Реестр и активные выпуски
  // ----------------------------------------------------------------------------
  /** Формирует путь к файлу состояния проекта или библиотеки. */
  function getStateUrl(kind, targetCode) {
    var prefix;

    if (kind == 'web_project') {
      prefix = 'project_';
    } else if (kind == 'library') {
      prefix = 'library_';
    } else {
      throw 'Неизвестный тип выпуска.';
    }

    return UrlAppendPath(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'state'), prefix + targetCode + '.json');
  }

  /** Читает идентификатор активного выпуска выбранной цели. */
  function getCurrentReleaseIdByTarget(kind, targetCode) {
    var stateUrl;
    var state;

    try {
      stateUrl = getStateUrl(kind, targetCode);
      if (tools.file_url_exists(stateUrl) == false) {
        return '';
      }
      state = readStoredRecord(tools.load_url_text_server(stateUrl));
      return getString(state.GetOptProperty('release_id', ''));
    } catch (error) {
      return '';
    }
  }

  /** Определяет, является публикация установкой или обновлением. */
  function getReleaseOperationType(kind, targetCode) {
    if (getCurrentReleaseIdByTarget(kind, targetCode) != '') {
      return 'update';
    }
    if (kind == 'web_project' && IsDirectory(UrlAppendPath(CONFIG.RELEASES.WEB_ROOT, targetCode))) {
      return 'update';
    }
    return 'publish';
  }

  /** Формирует путь к файлу истории выпуска. */
  function getHistoryUrl(releaseId) {
    return UrlAppendPath(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'history'), releaseId + '.json');
  }

  /** Сохраняет запись выпуска в файловой истории. */
  function saveHistory(record) {
    tools.put_url_text_server(getHistoryUrl(getRecordValue(record, 'release_id', '')), tools.object_to_text(record, 'json'));
  }

  /** Проверяет формат идентификатора выпуска перед обращением к файлам. */
  function isSafeReleaseId(value) {
    return isSafeCode(value, '0123456789_');
  }

  /** Извлекает код цели из текущего или исторического формата записи. */
  function getReleaseTargetCode(record) {
    var kind = getString(getRecordValue(record, 'kind', ''));

    if (kind == 'web_project') {
      return getString(getRecordValue(record, 'project_code', ''));
    }
    if (kind == 'library') {
      return getString(getRecordValue(record, 'library_code', ''));
    }
    throw 'В реестре указан неизвестный тип выпуска.';
  }

  /** Находит тип данных платформы для реестра выпусков. */
  function getReleaseDataTypeId() {
    var row = ArrayOptFirstElem(tools.xquery(
      "for $elem in object_data_types where $elem/code = '" + CONFIG.RELEASES.RELEASE_RECORD_TYPE_CODE +
      "' return $elem/Fields('id')"
    ));

    if (row == undefined || OptInt(row.id) < 1) {
      throw 'Тип данных реестра выпусков не найден.';
    }

    return OptInt(row.id);
  }

  /** Формирует название карточки выпуска в реестре. */
  function getReleaseRecordName(record) {
    var targetCode = getReleaseTargetCode(record);

    if (getString(getRecordValue(record, 'entry_type', '')) == 'release' &&
      getArtifactStatus(record) == 'deleted') {
      return 'Удалённый выпуск ' + targetCode;
    }
    if (getString(getRecordValue(record, 'entry_type', '')) == 'rollback') {
      return 'Откат ' + targetCode + ' к выпуску ' + getString(getRecordValue(record, 'source_release_id', ''));
    }
    if (getString(getRecordValue(record, 'operation_type', '')) == 'update') {
      if (getString(getRecordValue(record, 'kind', '')) == 'web_project') {
        return 'Обновление веб-проекта ' + targetCode;
      }
      return 'Обновление библиотеки ' + targetCode;
    }
    if (getString(getRecordValue(record, 'kind', '')) == 'web_project') {
      return 'Первичная публикация веб-проекта ' + targetCode;
    }
    return 'Первичная публикация библиотеки ' + targetCode;
  }

  /** Формирует краткое описание выпуска для карточки реестра. */
  function getReleaseRecordComment(record) {
    var comment = getString(getRecordValue(record, 'comment', ''));
    var targetCode = getReleaseTargetCode(record);

    if (comment != '') {
      return comment;
    }
    if (getString(getRecordValue(record, 'entry_type', '')) == 'release' &&
      getArtifactStatus(record) == 'deleted') {
      return 'Артефакт выпуска ' + targetCode + ' удалён по политике хранения.';
    }
    if (getString(getRecordValue(record, 'entry_type', '')) == 'rollback') {
      return 'Откат к выпуску ' + getString(getRecordValue(record, 'source_release_id', '')) + ' для ' + targetCode + '.';
    }
    if (getString(getRecordValue(record, 'operation_type', '')) == 'update') {
      return 'Обновление ' + targetCode + '.';
    }
    return 'Первичная публикация ' + targetCode + '.';
  }

  /** Создаёт карточку выпуска с данными публикации или отката. */
  function saveRegistryRecord(record) {
    var docRecord = tools.new_doc_by_name('object_data', false);
    var topElem;

    docRecord.BindToDb(DefaultDb);
    topElem = docRecord.TopElem;
    topElem.code = getRecordValue(record, 'release_id', '');
    topElem.name = getReleaseRecordName(record);
    topElem.object_data_type_id = getReleaseDataTypeId();
    topElem.status_id = 'active';
    topElem.create_date = Date();
    topElem.data_str = tools.object_to_text(record, 'json');
    topElem.comment = getReleaseRecordComment(record);
    docRecord.Save();
    return String(docRecord.DocID);
  }

  /** Обновляет данные существующей карточки выпуска. */
  function updateRegistryRecord(record) {
    var registryObjectId = getString(getRecordValue(record, 'registry_object_id', ''));
    var docRecord;
    var topElem;

    if (OptInt(registryObjectId) == undefined) {
      return false;
    }
    docRecord = tools.open_doc(OptInt(registryObjectId));
    if (docRecord == undefined) {
      return false;
    }
    topElem = docRecord.TopElem;
    topElem.name = getReleaseRecordName(record);
    topElem.comment = getReleaseRecordComment(record);
    topElem.data_str = tools.object_to_text(record, 'json');
    docRecord.Save();
    return true;
  }

  /** Сохраняет идентификатор и сведения об активном выпуске цели. */
  function saveCurrentRelease(record, currentUserId) {
    var targetCode = getReleaseTargetCode(record);
    var state = {
      release_id: getRecordValue(record, 'release_id', ''),
      kind: getRecordValue(record, 'kind', ''),
      target_code: targetCode,
      changed_at: String(Date()),
      actor_id: currentUserId
    };

    tools.put_url_text_server(
      getStateUrl(getRecordValue(record, 'kind', ''), targetCode),
      tools.object_to_text(state, 'json')
    );
  }

  /** Находит активный выпуск для цели из переданной записи. */
  function getCurrentReleaseId(record) {
    return getCurrentReleaseIdByTarget(getRecordValue(record, 'kind', ''), getReleaseTargetCode(record));
  }

  /** Читает запись выпуска из файловой истории по идентификатору. */
  function loadHistoryRecord(releaseId) {
    var historyUrl;
    var record;

    if (isSafeReleaseId(releaseId) == false) {
      throw 'Некорректный идентификатор выпуска.';
    }

    historyUrl = getHistoryUrl(releaseId);
    if (tools.file_url_exists(historyUrl) == false) {
      return undefined;
    }
    record = readStoredRecord(tools.load_url_text_server(historyUrl));
    if (getString(record.GetOptProperty('release_id', '')) != releaseId) {
      throw 'Файл истории выпуска повреждён.';
    }
    return record;
  }

  /** Ищет выпуск в реестре и при необходимости читает файловую историю. */
  function loadReleaseRecord(releaseId) {
    var row;
    var record;

    if (isSafeReleaseId(releaseId) == false) {
      throw 'Некорректный идентификатор выпуска.';
    }

    try {
      row = ArrayOptFirstElem(tools.xquery(
        "for $elem in object_datas where $elem/object_data_type_id = " + getReleaseDataTypeId() +
        " and $elem/code = '" + releaseId + "' return $elem/Fields('id', 'code', 'data_str')"
      ));
    } catch (error) {
      row = undefined;
    }

    if (row != undefined && getString(row.data_str) != '') {
      record = readStoredRecord(row.data_str);
      if (getString(record.GetOptProperty('release_id', '')) != releaseId) {
        throw 'Запись реестра повреждена.';
      }
      record.registry_object_id = getString(row.id);
      return record;
    }

    record = loadHistoryRecord(releaseId);
    if (record == undefined) {
      throw 'Выпуск не найден в реестре и истории.';
    }
    record.registry_object_id = '';
    return record;
  }

  /** Готовит данные выпуска для таблицы, включая состояние артефакта и возможность отката. */
  function getPublicReleaseRecord(record, registryObjectId, currentReleaseId) {
    var targetCode = getReleaseTargetCode(record);
    var artifactStatus = getArtifactStatus(record);
    if (currentReleaseId == undefined) {
      currentReleaseId = getCurrentReleaseId(record);
    }
    var isCurrent = currentReleaseId == getString(getRecordValue(record, 'release_id', ''));

    return {
      release_id: getRecordValue(record, 'release_id', ''),
      registry_object_id: getString(registryObjectId),
      entry_type: getString(getRecordValue(record, 'entry_type', '')),
      operation_type: getString(getRecordValue(record, 'operation_type', '')),
      source_release_id: getString(getRecordValue(record, 'source_release_id', '')),
      kind: getRecordValue(record, 'kind', ''),
      actor_id: getString(getRecordValue(record, 'actor_id', '')),
      created_at: getString(getRecordValue(record, 'created_at', '')),
      source_file: getString(getRecordValue(record, 'source_file', '')),
      comment: getString(getRecordValue(record, 'comment', '')),
      target_code: targetCode,
      code_library_id: getString(getRecordValue(record, 'code_library_id', '')),
      code_library_action: getString(getRecordValue(record, 'code_library_action', '')),
      file_count: OptInt(getRecordValue(record, 'file_count', 0)),
      folder_count: OptInt(getRecordValue(record, 'folder_count', 0)),
      extracted_bytes: OptInt(getRecordValue(record, 'extracted_bytes', 0)),
      artifact_status: artifactStatus,
      artifact_deleted_at: getString(getRecordValue(record, 'artifact_deleted_at', '')),
      is_current: isCurrent,
      can_rollback: getString(getRecordValue(record, 'entry_type', '')) == 'release' &&
        artifactStatus == 'available' && isCurrent == false
    };
  }

  /** Извлекает значение времени для сортировки записей выпуска. */
  function getReleaseSortKey(record) {
    var createdAt = getString(getRecordValue(record, 'created_at', ''));

    if (StrCharCount(createdAt) < 19) {
      return '';
    }
    return StrCharRangePos(createdAt, 6, 10) +
      StrCharRangePos(createdAt, 3, 5) +
      StrCharRangePos(createdAt, 0, 2) +
      StrCharRangePos(createdAt, 11, 13) +
      StrCharRangePos(createdAt, 14, 16) +
      StrCharRangePos(createdAt, 17, 19);
  }

  /** Вставляет запись в список истории по времени создания. */
  function insertReleaseRecordByCreatedAt(records, record) {
    var index;
    var recordKey = getReleaseSortKey(record);

    if (records.length == 0 || recordKey <= getReleaseSortKey(records[records.length - 1])) {
      records.push(record);
      return;
    }
    for (index = 0; index < records.length; index++) {
      if (recordKey > getReleaseSortKey(records[index])) {
        records.splice(index, 0, record);
        return;
      }
    }
    records.push(record);
  }

  /** Добавляет цель или полную запись выпуска в зависимости от запроса к реестру. */
  function addReleaseRegistryItem(result, record, registryObjectId) {
    var kind;
    var targetCode;
    var key;

    if (getString(record.GetOptProperty('release_id', '')) == '' ||
      getString(record.GetOptProperty('entry_type', '')) == '') {
      return;
    }
    kind = getString(getRecordValue(record, 'kind', ''));
    targetCode = getReleaseTargetCode(record);

    if (result.targetsOnly) {
      key = kind + ':' + targetCode;
      if (targetCode != '' && !result.seenTargets.GetOptProperty(key, false)) {
        result.seenTargets.SetProperty(key, true);
        result.items.push({ kind: kind, target_code: targetCode });
      }
    } else if (result.targetCode == '' || (kind == result.kind && targetCode == result.targetCode)) {
      insertReleaseRecordByCreatedAt(
        result.items,
        getPublicReleaseRecord(record, registryObjectId, result.currentReleaseId)
      );
    }
    result.hasRecords = true;
  }

  /** Добавляет записи из файловой истории при недоступности реестра. */
  function listHistoryRecords(result) {
    var historyDirectory = UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'history');
    var entries;
    var entry;
    var fileName;
    var releaseId;
    var record;

    try {
      entries = ReadDirectory(historyDirectory);
    } catch (error) {
      return;
    }
    for (entry in entries) {
      if (result.limited && result.items.length >= CONFIG.RELEASES.MAX_REGISTRY_ROWS) {
        break;
      }
      if (IsDirectory(entry)) {
        continue;
      }
      fileName = UrlFileName(entry);
      if (StrEnds(fileName, '.json', true) == false) {
        continue;
      }
      releaseId = StrLeftCharRange(fileName, StrCharCount(fileName) - 5);
      if (isSafeReleaseId(releaseId) == false) {
        continue;
      }
      try {
        record = loadHistoryRecord(releaseId);
        if (record != undefined) {
          addReleaseRegistryItem(result, record, '');
        }
      } catch (error) {
        LogEvent(CONFIG.RELEASES.LOG_NAME, 'SKIP malformed history record=' + fileName + ' error=' + error);
      }
    }
  }

  /** Возвращает список целей, историю одной цели или ограниченную общую выдачу. */
  function listReleaseRecords(kind, targetCode, targetsOnly) {
    var rows = [];
    var row;
    var result = {
      items: [],
      seenTargets: {},
      hasRecords: false,
      kind: kind,
      targetCode: targetCode,
      targetsOnly: targetsOnly,
      limited: !targetsOnly && targetCode == '',
      currentReleaseId: undefined
    };

    if (targetCode != '') {
      result.currentReleaseId = getCurrentReleaseIdByTarget(kind, targetCode);
    }
    try {
      rows = tools.xquery(
        "for $elem in object_datas where $elem/object_data_type_id = " + getReleaseDataTypeId() +
        " order by $elem/create_date descending return $elem/Fields('id', 'data_str')"
      );
    } catch (error) {
      LogEvent(CONFIG.RELEASES.LOG_NAME, 'SKIP registry query error=' + error);
    }
    for (row in rows) {
      if (result.limited && result.items.length >= CONFIG.RELEASES.MAX_REGISTRY_ROWS) {
        break;
      }
      try {
        addReleaseRegistryItem(result, readStoredRecord(row.data_str), row.id);
      } catch (error) {
        LogEvent(CONFIG.RELEASES.LOG_NAME, 'SKIP malformed registry record=' + row.id + ' error=' + error);
      }
    }
    if (!result.hasRecords) {
      listHistoryRecords(result);
    }
    return result.items;
  }

  // #endregion
  // ----------------------------------------------------------------------------

  // ----------------------------------------------------------------------------
  // #region Хранение и очистка артефактов
  // ----------------------------------------------------------------------------
  /** Читает выпуски одной цели для расчёта срока хранения артефактов. */
  function listTargetReleaseRecords(kind, targetCode) {
    var rows = [];
    var records = [];
    var errors = [];
    var row;
    var record;
    var releaseId;

    try {
      rows = tools.xquery(
        "for $elem in object_datas where $elem/object_data_type_id = " + getReleaseDataTypeId() +
        " order by $elem/create_date descending return $elem/Fields('id', 'data_str')"
      );
    } catch (error) {
      LogEvent(CONFIG.RELEASES.LOG_NAME, 'RETENTION registry query failed: ' + error);
      return records;
    }

    for (row in rows) {
      try {
        record = readStoredRecord(row.data_str);
        if (getString(getRecordValue(record, 'entry_type', '')) != 'release' ||
          getString(getRecordValue(record, 'kind', '')) != kind ||
          getReleaseTargetCode(record) != targetCode) {
          continue;
        }
        record.registry_object_id = getString(row.id);
        insertReleaseRecordByCreatedAt(records, record);
      } catch (error) {
        releaseId = getString(row.id);
        errors.push(releaseId + ': ' + error);
      }
    }

    if (errors.length > 0) {
      LogEvent(CONFIG.RELEASES.LOG_NAME, 'RETENTION skipped registry records: ' + errors.join('; '));
    }
    return records;
  }

  /** Проверяет наличие строки среди идентификаторов выпусков. */
  function arrayContainsString(values, value) {
    var index;

    for (index = 0; index < values.length; index++) {
      if (values[index] == value) {
        return true;
      }
    }
    return false;
  }

  /** Очищает временный каталог распаковки указанного выпуска. */
  function deleteReleaseStaging(releaseId) {
    var stagingUrl;

    if (isSafeReleaseId(releaseId) == false) {
      throw 'Недопустимый идентификатор временной папки.';
    }
    stagingUrl = getStagingUrl(releaseId);
    if (IsDirectory(stagingUrl) == false) {
      return false;
    }
    DeleteDirectory(stagingUrl);
    if (IsDirectory(stagingUrl)) {
      throw 'Временная папка выпуска осталась после удаления.';
    }
    return true;
  }

  /** Запускает очистку распаковки и записывает сбой очистки в журнал. */
  function cleanupStagingAfterDelivery(releaseId) {
    try {
      deleteReleaseStaging(releaseId);
    } catch (error) {
      LogEvent(CONFIG.RELEASES.LOG_NAME, 'STAGING cleanup failed release=' + releaseId + ' error=' + error);
    }
  }

  /** Удаляет устаревший артефакт и фиксирует это в истории выпуска. */
  function purgeReleaseArtifact(record, currentUserId) {
    var archiveUrl = getReleaseArchiveUrl(record);
    var releaseId = getString(getRecordValue(record, 'release_id', ''));
    var wasDeleted = getString(getRecordValue(record, 'artifact_status', '')) == 'deleted';
    var archiveDeleted = false;
    var stagingDeleted = false;

    if (tools.file_url_exists(archiveUrl) == true) {
      DeleteUrl(archiveUrl);
      if (tools.file_url_exists(archiveUrl) == true) {
        throw 'Архив выпуска остался после удаления.';
      }
      archiveDeleted = true;
    }
    stagingDeleted = deleteReleaseStaging(releaseId);
    if (wasDeleted && archiveDeleted == false && stagingDeleted == false) {
      return false;
    }
    record.artifact_status = 'deleted';
    record.artifact_deleted_at = String(Date());
    record.artifact_deleted_by = currentUserId;
    record.archive = '';
    saveHistory(record);
    if (updateRegistryRecord(record) == false) {
      throw 'Не удалось обновить карточку реестра.';
    }
    return true;
  }

  /** Сохраняет активный артефакт и ближайшие предыдущие артефакты в пределах лимита. */
  function applyRetentionPolicy(kind, targetCode, currentUserId) {
    var records = listTargetReleaseRecords(kind, targetCode);
    var currentReleaseId = getCurrentReleaseIdByTarget(kind, targetCode);
    var keptReleaseIds = [];
    var errors = [];
    var index;
    var record;
    var releaseId;
    var purgedCount = 0;
    var stagingCleanedCount = 0;

    for (index = 0; index < records.length; index++) {
      record = records[index];
      releaseId = getString(getRecordValue(record, 'release_id', ''));
      if (releaseId == currentReleaseId) {
        keptReleaseIds.push(releaseId);
        break;
      }
    }
    for (index = 0; index < records.length && keptReleaseIds.length < CONFIG.RELEASES.MAX_STORED_ARTIFACTS_PER_TARGET; index++) {
      record = records[index];
      releaseId = getString(getRecordValue(record, 'release_id', ''));
      if (arrayContainsString(keptReleaseIds, releaseId) == false &&
        isReleaseArtifactAvailable(record)) {
        keptReleaseIds.push(releaseId);
      }
    }
    for (index = 0; index < records.length; index++) {
      record = records[index];
      releaseId = getString(getRecordValue(record, 'release_id', ''));
      if (arrayContainsString(keptReleaseIds, releaseId)) {
        try {
          if (deleteReleaseStaging(releaseId)) {
            stagingCleanedCount++;
          }
        } catch (error) {
          errors.push(releaseId + ': ' + error);
        }
        continue;
      }
      try {
        if (purgeReleaseArtifact(record, currentUserId)) {
          purgedCount++;
        }
      } catch (error) {
        errors.push(releaseId + ': ' + error);
      }
    }

    if (purgedCount > 0 || stagingCleanedCount > 0) {
      LogEvent(
        CONFIG.RELEASES.LOG_NAME,
        'RETENTION target=' + kind + '/' + targetCode + ' kept=' + keptReleaseIds.length +
        ' purged=' + purgedCount + ' staging_cleaned=' + stagingCleanedCount
      );
    }
    if (errors.length > 0) {
      LogEvent(CONFIG.RELEASES.LOG_NAME, 'RETENTION failed target=' + kind + '/' + targetCode + ': ' + errors.join('; '));
    }
    return purgedCount;
  }

  // #endregion
  // ----------------------------------------------------------------------------

  // ----------------------------------------------------------------------------
  // #region Проверка данных и публикация
  // ----------------------------------------------------------------------------
  /** Проверяет наличие и допустимый размер файла перед декодированием. */
  function checkBase64(payload) {
    var base64Data = getString(payload.GetOptProperty('file_base64', ''));

    if (base64Data == '') {
      throw 'Файл не получен.';
    }

    if (StrCharCount(base64Data) > CONFIG.RELEASES.MAX_ARCHIVE_BASE64_CHARS) {
      throw 'Файл превышает лимит 25 МБ.';
    }

    return base64Data;
  }

  /** Требует явного подтверждения публикации или отката. */
  function checkConfirmation(payload) {
    if (getString(payload.GetOptProperty('confirmed', false)) != 'true') {
      throw 'Подтвердите развёртывание перед отправкой.';
    }
  }

  /** Проверяет и возвращает комментарий к выпуску. */
  function readReleaseComment(payload) {
    var comment = Trim(getString(payload.GetOptProperty('comment', '')));

    if (comment == '') {
      throw 'Опишите, что изменилось в выпуске.';
    }
    return comment;
  }

  /** Находит единственную корневую папку проекта в распакованном ZIP. */
  function getSingleProjectRoot(stagingUrl) {
    var entries = ReadDirectory(stagingUrl);
    var rootUrl = '';
    var folderCount = 0;
    var fileCount = 0;
    var entry;
    var projectCode;

    for (entry in entries) {
      if (IsDirectory(entry)) {
        folderCount++;
        rootUrl = entry;
      } else {
        fileCount++;
      }
    }

    if (folderCount != 1 || fileCount != 0) {
      throw 'ZIP должен содержать ровно одну корневую папку проекта и не иметь файлов в корне.';
    }

    projectCode = UrlFileName(rootUrl);
    if (isSafeCode(projectCode, CONFIG.RELEASES.PROJECT_CODE_CHARS) == false) {
      throw 'Недопустимое имя папки проекта. Разрешены латинские буквы, цифры, _ и -; длина до 64 символов.';
    }

    return {
      url: rootUrl,
      code: projectCode
    };
  }

  /** Проверяет структуру распакованных файлов и ограничения выпуска. */
  function inspectTree(sourceUrl, state, depth) {
    var entries;
    var entry;
    var name;
    var entrySize;

    if (depth > CONFIG.RELEASES.MAX_TREE_DEPTH) {
      throw 'Слишком глубокая структура папок в архиве.';
    }

    entries = ReadDirectory(sourceUrl);
    for (entry in entries) {
      name = UrlFileName(entry);
      if (isSafeLeafName(name) == false) {
        throw 'Архив содержит недопустимое имя файла или папки.';
      }

      if (IsDirectory(entry)) {
        state.folders++;
        inspectTree(entry, state, depth + 1);
      } else {
        state.files++;
        if (state.files > CONFIG.RELEASES.MAX_FILES) {
          throw 'В архиве больше 5000 файлов.';
        }

        entrySize = OptInt(UrlFileSize(entry));
        if (entrySize > 0) {
          state.bytes += entrySize;
        }
        if (state.bytes > CONFIG.RELEASES.MAX_EXTRACTED_BYTES) {
          throw 'Распакованный проект превышает лимит 200 МБ.';
        }
      }
    }
  }

  /** Копирует проверенное дерево файлов в каталог назначения. */
  function copyTree(sourceUrl, destinationUrl) {
    var entries = ReadDirectory(sourceUrl);
    var entry;
    var name;
    var destinationEntry;

    for (entry in entries) {
      name = UrlFileName(entry);
      destinationEntry = UrlAppendPath(destinationUrl, name);

      if (IsDirectory(entry)) {
        if (IsDirectory(destinationEntry) == false) {
          CreateDirectory(destinationEntry);
        }
        copyTree(entry, destinationEntry);
      } else {
        tools.copy_url(destinationEntry, entry);
      }
    }
  }

  /** Публикует проект из ZIP и сохраняет запись выпуска. */
  function releaseProject(payload, currentUserId) {
    var comment = readReleaseComment(payload);
    var releaseId = createReleaseId();
    var fileName = getString(payload.GetOptProperty('file_name', ''));
    var base64Data = checkBase64(payload);
    var archiveUrl;
    var stagingUrl;
    var projectRoot;
    var state = { files: 0, folders: 0, bytes: 0 };
    var destinationUrl;
    var record;
    var operationType;

    if (StrEnds(fileName, '.zip', true) == false || isSafeLeafName(fileName) == false) {
      throw 'Для проекта нужен ZIP-архив с корректным именем.';
    }

    prepareReleaseDirectories();
    archiveUrl = getArchiveUrl(releaseId, '.zip');
    stagingUrl = getStagingUrl(releaseId);
    CreateDirectory(stagingUrl);
    PutUrlData(archiveUrl, Base64Decode(base64Data));
    tools.zip_extract(archiveUrl, stagingUrl);

    projectRoot = getSingleProjectRoot(stagingUrl);
    inspectTree(projectRoot.url, state, 0);
    if (state.files < 1) {
      throw 'В папке проекта нет файлов для публикации.';
    }

    operationType = getReleaseOperationType('web_project', projectRoot.code);
    ObtainDirectory(CONFIG.RELEASES.WEB_ROOT, true);
    destinationUrl = UrlAppendPath(CONFIG.RELEASES.WEB_ROOT, projectRoot.code);
    ObtainDirectory(destinationUrl, true);
    copyTree(projectRoot.url, destinationUrl);
    cleanupStagingAfterDelivery(releaseId);

    record = {
      release_id: releaseId,
      entry_type: 'release',
      operation_type: operationType,
      kind: 'web_project',
      actor_id: currentUserId,
      created_at: String(Date()),
      source_file: fileName,
      comment: comment,
      project_code: projectRoot.code,
      target: destinationUrl,
      file_count: state.files,
      folder_count: state.folders,
      extracted_bytes: state.bytes,
      archive: archiveUrl,
      artifact_status: 'available',
      retention_policy: 'keep_latest_2',
      update_policy: 'overwrite_only'
    };
    record.registry_object_id = saveRegistryRecord(record);
    saveHistory(record);
    saveCurrentRelease(record, currentUserId);
    record.retention_purged_count = applyRetentionPolicy('web_project', projectRoot.code, currentUserId);
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'SUCCESS web_project release=' + releaseId + ' actor=' + currentUserId + ' target=' + destinationUrl + ' files=' + state.files + ' purged=' + record.retention_purged_count);

    return record;
  }

  /** Публикует JS-файл библиотеки, регистрирует её и сохраняет выпуск. */
  function releaseLibrary(payload, currentUserId) {
    var comment = readReleaseComment(payload);
    var releaseId = createReleaseId();
    var fileName = getString(payload.GetOptProperty('file_name', ''));
    var base64Data = checkBase64(payload);
    var code;
    var archiveUrl;
    var destinationUrl;
    var record;
    var operationType;
    var libraryRegistration;

    if (StrEnds(fileName, '.js', true) == false || isSafeLeafName(fileName) == false) {
      throw 'Для библиотеки нужен один JS-файл с корректным именем.';
    }

    code = StrLeftCharRange(fileName, StrCharCount(fileName) - 3);
    if (isSafeCode(code, CONFIG.RELEASES.LIBRARY_CODE_CHARS) == false) {
      throw 'Недопустимое имя библиотеки. Разрешены латинские буквы, цифры и _; длина до 64 символов.';
    }

    operationType = getReleaseOperationType('library', code);
    prepareReleaseDirectories();
    archiveUrl = getArchiveUrl(releaseId, '_' + code + '.js');
    PutUrlData(archiveUrl, Base64Decode(base64Data));

    ObtainDirectory(CONFIG.RELEASES.LIB_ROOT, true);
    destinationUrl = UrlAppendPath(CONFIG.RELEASES.LIB_ROOT, code + '.js');
    libraryRegistration = findCodeLibraryRegistration(code, destinationUrl);
    tools.copy_url(destinationUrl, archiveUrl);
    if (libraryRegistration.exists == false) {
      libraryRegistration.id = createCodeLibraryRegistration(code, destinationUrl);
    }

    record = {
      release_id: releaseId,
      entry_type: 'release',
      operation_type: operationType,
      kind: 'library',
      actor_id: currentUserId,
      created_at: String(Date()),
      source_file: fileName,
      comment: comment,
      library_code: code,
      code_library_id: libraryRegistration.id,
      code_library_action: libraryRegistration.action,
      target: destinationUrl,
      archive: archiveUrl,
      artifact_status: 'available',
      retention_policy: 'keep_latest_2',
      update_policy: 'replace_file_and_register_code_library'
    };
    record.registry_object_id = saveRegistryRecord(record);
    saveHistory(record);
    saveCurrentRelease(record, currentUserId);
    record.retention_purged_count = applyRetentionPolicy('library', code, currentUserId);
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'SUCCESS library release=' + releaseId + ' actor=' + currentUserId + ' target=' + destinationUrl + ' code_library_id=' + libraryRegistration.id + ' card_action=' + libraryRegistration.action + ' purged=' + record.retention_purged_count);

    return record;
  }

  // #endregion
  // ----------------------------------------------------------------------------

  // ----------------------------------------------------------------------------
  // #region Откат выпуска
  // ----------------------------------------------------------------------------
  /** Восстанавливает файлы проекта из сохранённого ZIP. */
  function restoreProjectRelease(sourceRecord, operationId) {
    var archiveUrl = getArchiveUrl(getRecordValue(sourceRecord, 'release_id', ''), '.zip');
    var stagingUrl = getStagingUrl(operationId);
    var projectRoot;
    var state = { files: 0, folders: 0, bytes: 0 };
    var destinationUrl;

    if (tools.file_url_exists(archiveUrl) == false) {
      throw 'Архив выбранного выпуска не найден.';
    }

    CreateDirectory(stagingUrl);
    tools.zip_extract(archiveUrl, stagingUrl);
    projectRoot = getSingleProjectRoot(stagingUrl);
    inspectTree(projectRoot.url, state, 0);
    if (state.files < 1 || projectRoot.code != getString(getRecordValue(sourceRecord, 'project_code', ''))) {
      throw 'Архив выпуска не соответствует записи реестра.';
    }

    ObtainDirectory(CONFIG.RELEASES.WEB_ROOT, true);
    destinationUrl = UrlAppendPath(CONFIG.RELEASES.WEB_ROOT, projectRoot.code);
    ObtainDirectory(destinationUrl, true);
    copyTree(projectRoot.url, destinationUrl);

    return {
      target: destinationUrl,
      file_count: state.files,
      folder_count: state.folders,
      extracted_bytes: state.bytes
    };
  }

  /** Восстанавливает JS-файл библиотеки из сохранённого артефакта. */
  function restoreLibraryRelease(sourceRecord) {
    var code = getString(getRecordValue(sourceRecord, 'library_code', ''));
    var archiveUrl;
    var destinationUrl;
    var libraryRegistration;

    if (isSafeCode(code, CONFIG.RELEASES.LIBRARY_CODE_CHARS) == false) {
      throw 'В реестре указано недопустимое имя библиотеки.';
    }

    archiveUrl = getArchiveUrl(getRecordValue(sourceRecord, 'release_id', ''), '_' + code + '.js');
    if (tools.file_url_exists(archiveUrl) == false) {
      throw 'Файл выбранного выпуска не найден.';
    }

    ObtainDirectory(CONFIG.RELEASES.LIB_ROOT, true);
    destinationUrl = UrlAppendPath(CONFIG.RELEASES.LIB_ROOT, code + '.js');
    libraryRegistration = findCodeLibraryRegistration(code, destinationUrl);
    tools.copy_url(destinationUrl, archiveUrl);
    if (libraryRegistration.exists == false) {
      libraryRegistration.id = createCodeLibraryRegistration(code, destinationUrl);
    }

    return {
      target: destinationUrl,
      code_library_id: libraryRegistration.id,
      code_library_action: libraryRegistration.action,
      file_count: 1,
      folder_count: 0,
      extracted_bytes: OptInt(UrlFileSize(archiveUrl))
    };
  }

  /** Восстанавливает выбранный выпуск и фиксирует отдельную операцию отката. */
  function rollbackRelease(payload, currentUserId) {
    var sourceReleaseId = getString(payload.GetOptProperty('release_id', ''));
    var sourceRecord = loadReleaseRecord(sourceReleaseId);
    var operationId = createReleaseId();
    var restored;
    var record;
    var updatePolicy = 'overwrite_only';

    if (getString(getRecordValue(sourceRecord, 'entry_type', '')) != 'release') {
      throw 'Откат возможен только на сохранённый выпуск, а не на операцию отката.';
    }
    if (isReleaseArtifactAvailable(sourceRecord) == false) {
      throw 'Артефакт выбранного выпуска удалён по политике хранения. Откат на него недоступен.';
    }

    prepareReleaseDirectories();
    if (getString(getRecordValue(sourceRecord, 'kind', '')) == 'web_project') {
      restored = restoreProjectRelease(sourceRecord, operationId);
    } else if (getString(getRecordValue(sourceRecord, 'kind', '')) == 'library') {
      restored = restoreLibraryRelease(sourceRecord);
    } else {
      throw 'Выпуск имеет неподдерживаемый тип.';
    }
    cleanupStagingAfterDelivery(operationId);
    if (getString(getRecordValue(sourceRecord, 'kind', '')) == 'library') {
      updatePolicy = 'replace_file_and_register_code_library';
    }

    record = {
      release_id: operationId,
      entry_type: 'rollback',
      source_release_id: getRecordValue(sourceRecord, 'release_id', ''),
      kind: getRecordValue(sourceRecord, 'kind', ''),
      actor_id: currentUserId,
      created_at: String(Date()),
      source_file: getRecordValue(sourceRecord, 'source_file', ''),
      project_code: getRecordValue(sourceRecord, 'project_code', ''),
      library_code: getRecordValue(sourceRecord, 'library_code', ''),
      code_library_id: getRecordValue(restored, 'code_library_id', ''),
      code_library_action: getRecordValue(restored, 'code_library_action', ''),
      target: restored.target,
      file_count: restored.file_count,
      folder_count: restored.folder_count,
      extracted_bytes: restored.extracted_bytes,
      update_policy: updatePolicy
    };
    record.registry_object_id = saveRegistryRecord(record);
    saveHistory(record);
    saveCurrentRelease(sourceRecord, currentUserId);
    record.retention_purged_count = applyRetentionPolicy(
      getString(getRecordValue(sourceRecord, 'kind', '')),
      getReleaseTargetCode(sourceRecord),
      currentUserId
    );
    LogEvent(
      CONFIG.RELEASES.LOG_NAME,
      'SUCCESS rollback operation=' + operationId + ' source=' + getRecordValue(sourceRecord, 'release_id', '') +
      ' actor=' + currentUserId + ' target=' + restored.target + ' purged=' + record.retention_purged_count
    );

    return record;
  }

  // #endregion
  // ----------------------------------------------------------------------------

  /** Проверяет сочетание типа и кода перед выдачей истории одной цели. */
  function listRequestedReleaseHistory(kind, targetCode) {
    var allowedChars;

    if (kind == '' && targetCode == '') {
      return { success: true, releases: listReleaseRecords('', '', false) };
    }
    if (kind == 'web_project') {
      allowedChars = CONFIG.RELEASES.PROJECT_CODE_CHARS;
    } else if (kind == 'library') {
      allowedChars = CONFIG.RELEASES.LIBRARY_CODE_CHARS;
    } else {
      return { success: false, code: 400, message: 'Выберите веб-проект или библиотеку.' };
    }
    if (!isSafeCode(targetCode, allowedChars)) {
      return { success: false, code: 400, message: 'Указано некорректное имя проекта или библиотеки.' };
    }
    return { success: true, releases: listReleaseRecords(kind, targetCode, false) };
  }

  if (method === 'list_release_targets') {
    return { success: true, targets: listReleaseRecords('', '', true) };
  }
  if (method === 'list_releases') {
    return listRequestedReleaseHistory(getString(kind), getString(targetCode));
  }

  try {
    var payload = tools.read_object(bodyText);
    checkConfirmation(payload);

    var record;
    switch (method) {
      case 'release_project': record = releaseProject(payload, userId); break;
      case 'release_library': record = releaseLibrary(payload, userId); break;
      case 'rollback_release': record = rollbackRelease(payload, userId); break;
      default: return { success: false, code: 400, message: 'Неизвестный метод запроса.' };
    }
    return { success: true, message: 'Операция доставки выполнена.', release: record };
  } catch (error) {
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'FAILED actor=' + userId + ' error=' + error);
    return { success: false, code: 422, message: 'Развёртывание не выполнено: ' + error };
  }
}

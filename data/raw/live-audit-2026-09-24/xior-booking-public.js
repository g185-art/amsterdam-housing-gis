
jQuery(function($) {
  var $modal = $('#yardi-modal');
  var i18n = {"next":"Next","loading":"Loading...","per_month":"per month","selected_prefix":"You've selected","get_notified":"Get notified","get_notified_desc":"Get notified when bookings open","no_rooms":"No rooms available at the moment.","room_unavailable":"The room you selected is not available at the moment, but we have another option for you.","unavailable_badge":"Not available","not_looking_for":"Not what you're looking for?","other_residences":"We have other residences in Amsterdam","city_url":"https:\/\/www.xiorstudenthousing.eu\/netherlands\/amsterdam\/","connection_error":"Connection error. Please try again.","turnstile_fail":"Please complete the verification."};
  var ajaxUrl = 'https://www.xiorstudenthousing.eu/wp-admin/admin-ajax.php';
  var propertyPageId = 498;
  var _entryPoint = null;
  var _selectedRoom = null;

  // Disabled until approved by the Charlotte — set to true to bring it back.
  var ROOMS_UNAVAILABLE_FEATURE = true;

  // true  = disable every room type with no availability
  // false = disable only the room type the user selected
  var DISABLE_ALL_UNAVAILABLE_ROOMS = true;

  var $tsEl     = $modal.find('.js-yardi-turnstile');
  var $tsErr    = $modal.find('.js-yardi-turnstile-error');
  var $tsStatus = $modal.find('.js-yardi-turnstile-status');
  var $tsWrapEl = $modal.find('.js-yardi-turnstile-wrap');
  var _tsWidgetId = null;

  function updateNextState() {
    var hasRoom = $modal.find('input[name="room_type"]:checked').length > 0;
    var ok = hasRoom && (window.__yardiTsVerified || !window.__yardiTsAvailable);
    $modal.find('.js-yardi-next').prop('disabled', !ok);
    if (window.__yardiTsVerified) {
      $tsStatus.hide();
      $tsErr.hide().text('');
    }
  }
  window.__yardiTsOnChange = updateNextState;
  updateNextState();

  function turnstileGiveUp() {
    window.__yardiTsAvailable = false;
    $tsWrapEl.hide();
    updateNextState();
  }

  function ensureTurnstile(attempt) {
    if (!window.__yardiTsAvailable || !$tsEl.length) return;
    if (_tsWidgetId !== null) return;
    attempt = attempt || 0;
    if (!window.turnstile) {
      if (attempt > 40) { turnstileGiveUp(); return; }
      setTimeout(function(){ ensureTurnstile(attempt + 1); }, 150);
      return;
    }
    try {
      _tsWidgetId = window.turnstile.render($tsEl[0], {
        sitekey: $tsEl.data('sitekey'),
        action: 'yardi_room_availability',
        callback: window.onYardiTsSuccess,
        'expired-callback': window.onYardiTsReset,
        'error-callback': window.onYardiTsReset,
        'timeout-callback': window.onYardiTsReset
      });
      $tsStatus.hide();
    } catch (e) {
      turnstileGiveUp();
    }
  }

  // Re-evaluate Next on room type selection
  $modal.on('change', 'input[name="room_type"]', function() {
    $modal.find('.modal-room-unavailable-msg, .modal-room-unavailable-cta').remove();
    restoreFooter();
    updateNextState();
  });

  function clearRoomAvailabilityState() {
    $modal.find('.modal-room-card').removeClass('is-unavailable')
      .find('input[name="room_type"]').prop('disabled', false);
    $modal.find('.modal-room-unavailable-badge, .modal-room-unavailable-msg, .modal-room-unavailable-cta').remove();
    restoreFooter();
  }

  function showFullyBooked() {
    $modal.find('[data-step="1"], [data-step="2"]').hide();
    $modal.find('[data-step="fullybooked"]').show();
    $modal.find('.js-yardi-next, .js-yardi-back, .js-yardi-book').hide();
    $tsWrapEl.hide();
    $modal.find('.js-yardi-close-unavailable').show();
    var $scr = $modal.find('.modal-body');
    if ($scr.length) $scr.scrollTop(0);
  }

  function restoreFooter() {
    $modal.find('.js-yardi-close-unavailable').hide();
    if ($modal.find('[data-step="1"]').is(':visible')) {
      $modal.find('.js-yardi-next').show();
      if (window.__yardiTsAvailable) $tsWrapEl.show();
    }
  }

  // Flags room types without availability. Returns true if at least one type still has units.
  function markUnavailableRooms(map, selectedRoomTypeId) {
    var anyAvailable = false;
    $modal.find('input[name="room_type"]').each(function() {
      var $input = $(this);
      var roomId = String($input.data('room-id'));
      var isSelected = String(selectedRoomTypeId) === roomId;
      var count = (map && map[roomId] != null) ? parseInt(map[roomId], 10) : (isSelected ? 0 : null);

      if (count > 0) { anyAvailable = true; return; }
      if (count !== 0) return;
      if (!DISABLE_ALL_UNAVAILABLE_ROOMS && !isSelected) return;

      $input.prop('checked', false).prop('disabled', true);
      var $card = $input.closest('.modal-room-card').addClass('is-unavailable');
      if (!$card.find('.modal-room-unavailable-badge').length) {
        $card.find('.modal-room-details').append('<span class="modal-room-unavailable-badge">' + i18n.unavailable_badge + '</span>');
      }
    });
    return anyAvailable;
  }

  // Track room_search on modal open
  function fireRoomSearch(entryPoint, roomName) {
    if (typeof xiorTrack === 'function') {
      xiorTrack('room_search', {
        search_entry_point: entryPoint,
        room_name: roomName || null,
        start_date: null,
        end_date: null,
        occupancy: null
      });
    }
  }

  // Open from booking bar
  $(document).on('click', '.js-open-yardi-booking', function(e) {
    e.preventDefault();
    _entryPoint = 'booking_bar';
    fireRoomSearch('booking_bar', null);
    openModal($modal[0]);
    ensureTurnstile();
  });

  // Preselect room type when opening from a room block
  $(document).on('click', '.open-yardi-popup', function(e) {
    e.preventDefault();
    _entryPoint = 'room_card';
    var roomId = $(this).data('room-id');
    var roomName = null;
    if (roomId) {
      var $radio = $modal.find('input[name="room_type"][data-room-id="' + roomId + '"]');
      if ($radio.length) {
        $radio.prop('checked', true).trigger('change');
        roomName = $radio.closest('.modal-room-card').find('.modal-room-name').text() || null;
      }
    }
    fireRoomSearch('room_card', roomName);
    openModal( $modal[0] );
    ensureTurnstile();
  });


  function updateSelectedRoomSection(room) {
    var $section = $modal.find('.modal-selected-room');
    if (!room) { $section.hide(); return; }

    $section.find('.js-selected-room-image').attr('src', room.image || '').attr('alt', room.type);
    $section.find('.js-selected-room-title').text(i18n.selected_prefix + " " + room.type);

    var meta = [];
    if (room.sqm) meta.push(room.sqm + 'm<sup>2</sup>');
    if (room.beds) meta.push(room.beds + ' bed' + (room.beds > 1 ? 's' : ''));
    if (room.baths) meta.push(room.baths + ' bath' + (room.baths > 1 ? 's' : ''));
    $section.find('.js-selected-room-meta').html(meta.map(function(m) { return '<li>' + m + '</li>'; }).join(''));

    if (room.price) {
      var formatted = parseFloat(room.price).toLocaleString('nl-NL', {minimumFractionDigits: 2, maximumFractionDigits: 2});
      $section.find('.js-selected-room-price').html('<strong>From &euro;' + formatted + '</strong> <span>' + i18n.per_month + '</span>');
    } else {
      $section.find('.js-selected-room-price').empty();
    }

    if (room.features_html) {
      $section.find('.js-selected-room-features-list').html(room.features_html);
      $section.find('.js-selected-room-features').show();
    } else {
      $section.find('.js-selected-room-features').hide();
    }

    $section.find('.js-selected-room-description').html(room.description || '');
    $section.show();
  }

  $modal.on('click', '.js-yardi-next', function() {
    var $btn = $(this);
    var $selectedRadio = $modal.find('input[name="room_type"]:checked');
    var selectedRoomTypeId = $selectedRadio.data('room-id') || 0;
    var selectedRoomName = $selectedRadio.closest('.modal-room-card').find('.modal-room-name').text() || null;

    // Default entry point if not set by room_card
    if (!_entryPoint) _entryPoint = 'booking_bar';

    // Track: room_type_selected
    if (typeof xiorTrack === 'function') {
      xiorTrack('room_type_selected', {
        search_entry_point: _entryPoint,
        room_name: selectedRoomName,
        start_date: null,
        end_date: null,
        occupancy: null
      });
    }

    var tsToken = '';
    try { if (window.turnstile && $tsEl.length) tsToken = turnstile.getResponse($tsEl[0]) || ''; } catch (e) {}
    if (!tsToken && window.__yardiTsAvailable) {
      $tsErr.text(i18n.turnstile_fail).show();
      var $scroller = $modal.find('.modal-body');
      if (!$scroller.length) $scroller = $modal;
      var elTop = $tsWrapEl.offset().top - $scroller.offset().top + $scroller.scrollTop();
      $scroller.animate({ scrollTop: Math.max(0, elTop - 16) }, 250);
      return;
    }
    $tsErr.hide().text('');

    $btn.prop('disabled', true).text(i18n.loading);

    $.post(ajaxUrl, {
      action: 'yardi_room_availability',
      'cf-turnstile-response': tsToken,
      property_page_id: propertyPageId,
      room_type_id: selectedRoomTypeId,
      semester_id: $modal.find('input[name="semester"]').val() || '',
      // TEMP TESTING: append ?yardi_debug_unavailable=1 to the page URL
      yardi_debug_unavailable: /[?&]yardi_debug_unavailable=1/.test(location.search) ? 1 : '',
      yardi_debug_fullybooked: /[?&]yardi_debug_fullybooked=1/.test(location.search) ? 1 : ''
    }, function(res) {
      // Hide any previous error
      $modal.find('.modal-error').remove();

      if (!res.success) {
        var msg = (res.data && res.data.message) ? res.data.message : 'Something went wrong. Please try again.';
        $modal.find('.modal-body').append('<div class="modal-error"><span>' + msg + '</span><button type="button" class="modal-error__close">&times;</button><div class="modal-error__waitlist-wrap"><button type="button" class="btn btn-primary modal-error__waitlist" data-modal-open="waitlist-modal">' + i18n.get_notified + '</button><p class="modal-error__waitlist-desc">' + i18n.get_notified_desc + '</p></div></div>');
        return;
      }

      if (!res.data.units || !res.data.units.length) {
        if (!ROOMS_UNAVAILABLE_FEATURE) {
          $modal.find('.modal-body').append('<div class="modal-error"><span>' + i18n.no_rooms + '</span><button type="button" class="modal-error__close">&times;</button><div class="modal-error__waitlist-wrap"><button type="button" class="btn btn-primary modal-error__waitlist" data-modal-open="waitlist-modal">' + i18n.get_notified + '</button><p class="modal-error__waitlist-desc">' + i18n.get_notified_desc + '</p></div></div>');
          return;
        }
        clearRoomAvailabilityState();
        if (markUnavailableRooms(res.data.availability_by_room, selectedRoomTypeId)) {
          // Other room types still have availability — stay on step 1
          $modal.find('[data-step="1"]').prepend('<p class="modal-room-unavailable-msg">' + i18n.room_unavailable + '</p>');
          var ctaHtml = '<div class="modal-room-unavailable-cta"><p class="modal-room-unavailable-cta__title">' + i18n.not_looking_for + ' ';
          if (i18n.other_residences && i18n.city_url) {
            ctaHtml += '<a href="' + i18n.city_url + '">' + i18n.other_residences + '</a>';
          } else {
            ctaHtml += '<button type="button" class="modal-room-unavailable-cta__link modal-error__waitlist" data-modal-open="waitlist-modal">' + i18n.get_notified + '</button>';
          }
          ctaHtml += '</p></div>';
          $modal.find('[data-step="1"]').append(ctaHtml);

          $modal.find('.js-yardi-next').hide();
          $tsWrapEl.hide();
          $modal.find('.js-yardi-close-unavailable').show();
          updateNextState();
          var $scr = $modal.find('.modal-body');
          if ($scr.length) $scr.animate({ scrollTop: 0 }, 250);
          return;
        }
        showFullyBooked();
        return;
      }

      var $list = $modal.find('.modal-room-selection__list');
      $list.empty();

      var dateIcon = 'https://www.xiorstudenthousing.eu/wp-content/themes/xiorstudenthousing/dist/icons/date.svg';

      $.each(res.data.units, function(i, unit) {
        var price = parseFloat(unit.minimumRent || 0).toLocaleString('nl-NL', {minimumFractionDigits: 2, maximumFractionDigits: 2});
        var price_max = parseFloat(unit.maximumRent || 0).toLocaleString('nl-NL', {minimumFractionDigits: 2, maximumFractionDigits: 2});
        var applyUrl = unit.applyOnlineURL || '';
        var name = unit.apartmentName || unit.floorplanName || '';
        var sqm = unit.sqM || unit.sqm ||'';
        var available = unit.availableDate || 'Now';

        var html = '<label class="modal-room-option">'
          + '<input type="radio" name="selected_room" value="' + (unit.apartmentId || i) + '"'
          + (applyUrl ? ' data-apply-url="' + applyUrl + '"' : '')
          + (i === 0 ? ' checked' : '') + '>'
          + '<span class="modal-room-option__card">'
          + '<span class="modal-room-option__detail modal-room-option__detail--room">'
          + '<span class="modal-room-option__icon modal-room-option__icon--hash" aria-hidden="true">#</span>'
          + '<span class="modal-room-option__text">' + name + '</span></span>';

        if (sqm) {
          html += '<span class="modal-room-option__detail modal-room-option__detail--size">'
            + '<span class="modal-room-option__icon modal-room-option__icon--area" aria-hidden="true">'
            + '<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg" fill="none"><path d="M5 2.5H2.5V5M11 2.5H13.5V5M5 13.5H2.5V11M11 13.5H13.5V11" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" /></svg>'
            + '</span><span class="modal-room-option__text">' + sqm + 'm<sup>2</sup></span></span>';
        }

        html += '<span class="modal-room-option__detail modal-room-option__detail--date">';
        if (dateIcon) {
          html += '<span class="modal-room-option__icon" aria-hidden="true"><img src="' + dateIcon + '" alt=""></span>';
        }
        html += '<span class="modal-room-option__text">' + available + '</span></span>';
        
        var priceText = price;
        if (price_max && price_max !== price) {
          priceText += ' - ' + price_max;
        }
        html += '<span class="modal-room-option__detail modal-room-option__detail--price">'
      + '<span class="modal-room-option__icon modal-room-option__icon--currency" aria-hidden="true">&euro;</span>'
      + '<span class="modal-room-option__text">' + priceText + '</span></span>'
      + '<span class="modal-room-option__indicator" aria-hidden="true"></span>'
      + '</span></label>';

        $list.append(html);
      });

      // Update selected room section from API response
      _selectedRoom = { room_name: res.data.selected_room ? res.data.selected_room.type : selectedRoomName, room_number: null, room_rate: null, currency_code: 'EUR' };
      updateSelectedRoomSection(res.data.selected_room);

      // Fire room_selected for the pre-checked room (first or only room)
      var $checkedRoom = $list.find('input[name="selected_room"]:checked');
      if ($checkedRoom.length) {
        var $opt = $checkedRoom.closest('.modal-room-option');
        _selectedRoom = {
          room_name: _selectedRoom ? _selectedRoom.room_name : selectedRoomName,
          room_number: $opt.find('.modal-room-option__detail--room .modal-room-option__text').text() || null,
          room_rate: parseFloat($opt.find('.modal-room-option__detail--price .modal-room-option__text').text().replace(/[^\d.,]/g, '').replace(',', '.')) || null,
          currency_code: 'EUR'
        };
        if (typeof xiorTrack === 'function') {
          xiorTrack('room_selected', $.extend({
            search_entry_point: _entryPoint,
            start_date: null,
            end_date: null
          }, _selectedRoom));
        }
      }

      // Show step 2
      $modal.find('[data-step="1"]').hide();
      $modal.find('[data-step="2"]').show();
      $modal.find('.js-yardi-next').hide();
      $modal.find('.js-yardi-back, .js-yardi-book').show();
      $modal.find('.js-yardi-book').prop('disabled', false);
      $tsWrapEl.hide();
    }).fail(function() {
      $modal.find('.modal-error').remove();
      $modal.find('.modal-body').append('<div class="modal-error"><span>' + i18n.connection_error + '</span><button type="button" class="modal-error__close">&times;</button><div class="modal-error__waitlist-wrap"><button type="button" class="btn btn-primary modal-error__waitlist" data-modal-open="waitlist-modal">' + i18n.get_notified + '</button><p class="modal-error__waitlist-desc">' + i18n.get_notified_desc + '</p></div></div>');
    }).always(function() {
      $btn.text(i18n.next);
      try { if (window.turnstile && $tsEl.length) turnstile.reset($tsEl[0]); } catch (e) {}
      window.__yardiTsVerified = false;
      updateNextState();
    });
  });

  $modal.on('click', '.js-yardi-back', function() {
    $modal.find('.modal-error').remove();
    $modal.find('[data-step="2"]').hide();
    $modal.find('[data-step="1"]').show();
    $modal.find('.js-yardi-back, .js-yardi-book').hide();
    $modal.find('.js-yardi-next').show();
    $tsWrapEl.show();
  });

  $modal.on('click', '.js-yardi-close-unavailable', function() {
    $modal.find('.modal-close').trigger('click');
  });

  $modal.on('click', '.modal-error__close', function() {
    $(this).closest('.modal-error').remove();
  });

  $modal.on('click', '.modal-error__waitlist', function() {
    $modal.find('.modal-close').trigger('click');
    var waitlistModal = document.getElementById('waitlist-modal');
    if (waitlistModal && typeof openModal === 'function') {
      openModal(waitlistModal);
    }
  });

  // Track: room_selected when user picks a room in step 2
  $modal.on('change', 'input[name="selected_room"]', function() {
    var $opt = $(this).closest('.modal-room-option');
    _selectedRoom = {
      room_name: _selectedRoom ? _selectedRoom.room_name : null,
      room_number: $opt.find('.modal-room-option__detail--room .modal-room-option__text').text() || null,
      room_rate: parseFloat($opt.find('.modal-room-option__detail--price .modal-room-option__text').text().replace(/[^\d.,]/g, '').replace(',', '.')) || null,
      currency_code: 'EUR'
    };
    if (typeof xiorTrack === 'function') {
      xiorTrack('room_selected', $.extend({
        search_entry_point: _entryPoint,
        start_date: null,
        end_date: null
      }, _selectedRoom));
    }
  });

  // Start booking — redirect to apply URL
  $modal.on('click', '.js-yardi-book', function(e) {
    e.preventDefault();
    var applyUrl = $modal.find('input[name="selected_room"]:checked').data('apply-url');

    // Track: yardi_click
    if (typeof xiorTrack === 'function') {
      xiorTrack('yardi_click', $.extend({
        search_entry_point: _entryPoint,
        start_date: null,
        end_date: null
      }, _selectedRoom || {}));
    }

    if (applyUrl) {
      location.href=applyUrl;
    }
  });

  // Reset modal when closed
  $modal.on('click', '.modal-close, .modal-overlay', function() {
    _entryPoint = null;
    _selectedRoom = null;
    $modal.find('.modal-error').remove();
    $modal.find('[data-step="2"]').hide();
    $modal.find('[data-step="1"]').show();
    $modal.find('.js-yardi-back, .js-yardi-book').hide().prop('disabled', true);
    $modal.find('.js-yardi-next').show();
    $tsWrapEl.show();
    $modal.find('[data-step="fullybooked"]').hide();
    clearRoomAvailabilityState();
    $modal.find('input[name="room_type"]').prop('checked', false);
    $modal.find('input[name="selected_room"]').prop('checked', false);
    $modal.find('.modal-room-selection__list').empty();
    $modal.find('.js-modal-select-value').each(function() {
      $(this).text($(this).closest('.js-modal-select').data('placeholder') || 'Please select');
    });
    $modal.find('input[type="hidden"]').val('');
  });
});

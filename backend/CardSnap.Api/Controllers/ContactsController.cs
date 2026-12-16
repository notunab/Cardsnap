using CardSnap.Api.Data;
using CardSnap.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CardSnap.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ContactsController : ControllerBase
    {
        private readonly CardSnapDbContext _context;

        public ContactsController(CardSnapDbContext context)
        {
            _context = context;
        }

        // TEST DATABASE CONNECTION
        [HttpGet("test-db")]
        public async Task<IActionResult> TestDatabase()
        {
            try
            {
                var conn = _context.Database.GetDbConnection();
                await conn.OpenAsync();
                await conn.CloseAsync();

                return Ok(new { message = "Supabase database connected successfully!" });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new
                {
                    message = "Database connection failed.",
                    error = ex.Message,
                    inner = ex.InnerException?.Message
                });
            }
        }

        // GET ALL CONTACTS
        [HttpGet]
        public async Task<IActionResult> GetContacts()
        {
            var contacts = await _context.Contacts
                .AsNoTracking()
                .OrderByDescending(c => c.CreatedAt)
                .ToListAsync();

            return Ok(contacts);
        }

        // GET CONTACT BY ID
        [HttpGet("{id:guid}")]
        public async Task<IActionResult> GetContact(Guid id)
        {
            var contact = await _context.Contacts
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == id);

            if (contact == null)
                return NotFound(new { message = "Contact not found." });

            return Ok(contact);
        }

        // ADD NEW CONTACT
        [HttpPost]
        public async Task<IActionResult> AddContact(
            [FromBody] ContactRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return BadRequest(new
                {
                    message = "Contact name is required."
                });
            }

            var contact = new Contact
            {
                Id = Guid.NewGuid(),
                Name = request.Name.Trim(),
                Company = request.Company,
                Designation = request.Designation,
                Email = request.Email,
                Phone = request.Phone,
                Website = request.Website,
                Address = request.Address,
                Notes = request.Notes,
                RawOcrText = request.RawOcrText,
                Photo = request.Photo,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow
            };

            _context.Contacts.Add(contact);
            await _context.SaveChangesAsync();

            return Ok(new
            {
                message = "Contact added successfully!",
                contact
            });
        }

        // UPDATE CONTACT
        [HttpPut("{id:guid}")]
        public async Task<IActionResult> UpdateContact(
            Guid id,
            [FromBody] ContactRequest request)
        {
            var contact = await _context.Contacts
                .FirstOrDefaultAsync(c => c.Id == id);

            if (contact == null)
            {
                return NotFound(new
                {
                    message = "Contact not found."
                });
            }

            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return BadRequest(new
                {
                    message = "Contact name is required."
                });
            }

            contact.Name = request.Name.Trim();
            contact.Company = request.Company;
            contact.Designation = request.Designation;
            contact.Email = request.Email;
            contact.Phone = request.Phone;
            contact.Website = request.Website;
            contact.Address = request.Address;
            contact.Notes = request.Notes;
            contact.RawOcrText = request.RawOcrText;
            contact.Photo = request.Photo ?? contact.Photo;
            contact.UpdatedAt = DateTimeOffset.UtcNow;

            await _context.SaveChangesAsync();

            return Ok(new
            {
                message = "Contact updated successfully!",
                contact
            });
        }

        // DELETE CONTACT
        [HttpDelete("{id:guid}")]
        public async Task<IActionResult> DeleteContact(Guid id)
        {
            var contact = await _context.Contacts
                .FirstOrDefaultAsync(c => c.Id == id);

            if (contact == null)
            {
                return NotFound(new
                {
                    message = "Contact not found."
                });
            }

            _context.Contacts.Remove(contact);
            await _context.SaveChangesAsync();

            return Ok(new
            {
                message = "Contact deleted successfully!"
            });
        }
    }

    // REQUEST MODEL
    public class ContactRequest
    {
        public string Name { get; set; } = "";

        public string? Designation { get; set; }
        public string? Company { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? Website { get; set; }
        public string? Address { get; set; }
        public string? Notes { get; set; }
        public string? RawOcrText { get; set; }
        public string? Photo { get; set; }
    }
}